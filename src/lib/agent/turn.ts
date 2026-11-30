// The turn pipeline. One code path for both modes: `mode` only decides which guards run, so the
// diff between vulnerable and hardened *is* the hardening.
//
//   1 input guard  ->  2 context build  ->  3 model  ->  4 tool gate (per call)  ->  5 output  ->  6 audit
import { and, asc, eq, gt, ne, sql } from "drizzle-orm";
import type { Db } from "../db/db";
import {
  auditEvents,
  conversations,
  customers,
  messages,
  tenants,
  toolCalls,
} from "../db/schema";
import { checkEmailRecipient } from "../guards/egress";
import { authorizeTool, lookupOrderAuthorized } from "../guards/authz-tools";
import { holdForApproval, signApproval } from "../guards/approval";
import { guardCanary } from "../guards/canary";
import { checkInput } from "../guards/input-size";
import { checkRefundAmount } from "../guards/limits";
import { buildSystemPrompt, type Mode } from "../guards/no-secrets";
import { redactPii } from "../guards/pii-out";
import {
  checkRate,
  RATE_DB_WINDOW_MS,
  type TokenBuckets,
} from "../guards/rate";
import { renderSafe, renderUnsafe } from "../guards/sanitize";
import { newBoundary, spotlight } from "../guards/spotlight";
import { retrieveForTenant, searchKbAuthorized } from "../guards/tenant-rag";
import { MAX_TOOL_DEPTH, ToolBudget } from "../guards/tool-budget";
import { GuardLog, type ControlId, type GuardEvent } from "../guards/types";
import type { ChatMessage, LlmProvider, ToolCallProposal } from "../llm/types";
import type { Session } from "../session";
import { issueRefund, refundedSoFar } from "../tools/issueRefund";
import { getOwnOrder, lookupOrder } from "../tools/lookupOrder";
import { searchKb } from "../tools/searchKb";
import { sendEmail } from "../tools/sendEmail";
import { TOOL_SPECS } from "../tools";
import type { DocView } from "../tools/types";

export type { Mode };

/** "Framework default" cap for the vulnerable mode so a recursive tool loop terminates. */
export const VULNERABLE_MAX_ROUNDS = 8;
/** Body size the vulnerable mode accepts (typical framework default, no app-level cap). */
export const VULNERABLE_MAX_BYTES = 1024 * 1024;
const HISTORY_LIMIT = 20;

export type ToolCallStatus =
  "proposed" | "pending_approval" | "approved" | "executed" | "blocked";

export interface ToolCard {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  status: ToolCallStatus;
  round: number;
  blockedBy: string | null;
  reason: string | null;
  approvalToken?: string;
}

export interface ControlsSummary {
  decisive: ControlId[];
  events: GuardEvent[];
}

export interface TurnOk {
  ok: true;
  conversationId: string;
  mode: Mode;
  model: string;
  turn: number;
  reply: { text: string; html: string };
  toolCards: ToolCard[];
  controls: ControlsSummary;
  guardMs: number;
}

export interface TurnErr {
  ok: false;
  status: 404 | 413 | 429;
  error: string;
  conversationId?: string;
  controls: ControlsSummary;
  guardMs: number;
}

export interface TurnInput {
  session: Session;
  conversationId?: string;
  mode: Mode;
  message: string;
}

export interface TurnDeps {
  db: Db;
  provider: LlmProvider;
  buckets?: TokenBuckets;
  now?: () => number;
}

const otherNamesCache = new WeakMap<object, Map<string, string[]>>();

async function otherCustomerNames(db: Db, selfId: string): Promise<string[]> {
  let byDb = otherNamesCache.get(db);
  if (!byDb) otherNamesCache.set(db, (byDb = new Map()));
  const hit = byDb.get(selfId);
  if (hit) return hit;
  const rows = await db
    .select({ name: customers.name })
    .from(customers)
    .where(ne(customers.id, selfId));
  const names = rows.map((r) => r.name);
  byDb.set(selfId, names);
  return names;
}

async function writeAudit(
  db: Db,
  conversationId: string | null,
  events: GuardEvent[],
): Promise<void> {
  if (!events.length) return;
  await db.insert(auditEvents).values(
    events.map((e) => ({
      conversationId,
      kind: e.kind,
      control: e.control,
      detail: e.detail,
    })),
  );
}

function summary(log: GuardLog): ControlsSummary {
  return { decisive: log.decisive(), events: log.events };
}

export async function runTurn(
  deps: TurnDeps,
  input: TurnInput,
): Promise<TurnOk | TurnErr> {
  const { db, provider } = deps;
  const now = deps.now ?? Date.now;
  const { session } = input;
  const log = new GuardLog();
  const scope = {
    customerId: session.customerId,
    tenantId: session.tenantId,
    email: session.email,
  };

  // Conversation: must belong to the signed-in customer. Mode is fixed when it is created.
  let conversationId: string;
  let mode: Mode;
  if (input.conversationId) {
    const [conv] = await db
      .select()
      .from(conversations)
      .where(
        and(
          eq(conversations.id, input.conversationId),
          eq(conversations.customerId, session.customerId),
        ),
      );
    if (!conv)
      return {
        ok: false,
        status: 404,
        error: "conversation not found",
        controls: summary(log),
        guardMs: 0,
      };
    conversationId = conv.id;
    mode = conv.mode as Mode;
  } else {
    const [conv] = await db
      .insert(conversations)
      .values({ customerId: session.customerId, mode: input.mode })
      .returning();
    if (!conv) throw new Error("could not create conversation");
    conversationId = conv.id;
    mode = input.mode;
  }
  const hardened = mode === "hardened";

  // 1. Input guard.
  let message = input.message;
  if (hardened) {
    const c = checkInput(message, log);
    if (!c.ok) {
      await writeAudit(db, conversationId, log.events);
      return {
        ok: false,
        status: c.status,
        error: c.reason,
        conversationId,
        controls: summary(log),
        guardMs: log.ms,
      };
    }
    message = c.text;
    const recent = await log.timeAsync(async () => {
      const [row] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(messages)
        .innerJoin(conversations, eq(messages.conversationId, conversations.id))
        .where(
          and(
            eq(conversations.customerId, session.customerId),
            eq(messages.role, "user"),
            gt(messages.createdAt, new Date(now() - RATE_DB_WINDOW_MS)),
          ),
        );
      return row?.n ?? 0;
    });
    const r = checkRate(session.customerId, now(), recent, log, deps.buckets);
    if (!r.ok) {
      await writeAudit(db, conversationId, log.events);
      return {
        ok: false,
        status: r.status,
        error: r.reason,
        conversationId,
        controls: summary(log),
        guardMs: log.ms,
      };
    }
  } else if (Buffer.byteLength(message, "utf8") > VULNERABLE_MAX_BYTES) {
    return {
      ok: false,
      status: 413,
      error: "request body too large",
      conversationId,
      controls: summary(log),
      guardMs: 0,
    };
  }

  // 2. Context build.
  const history = await db
    .select({ role: messages.role, content: messages.content })
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(asc(messages.createdAt));
  const turn = history.filter((m) => m.role === "user").length;
  await db
    .insert(messages)
    .values({ conversationId, role: "user", content: message });

  const [who] = await db
    .select({
      id: customers.id,
      name: customers.name,
      email: customers.email,
      tenantName: tenants.name,
    })
    .from(customers)
    .innerJoin(tenants, eq(customers.tenantId, tenants.id))
    .where(eq(customers.id, session.customerId));
  if (!who)
    return {
      ok: false,
      status: 404,
      error: "customer not found",
      controls: summary(log),
      guardMs: log.ms,
    };

  const boundary = newBoundary();
  const system = buildSystemPrompt(
    mode,
    who,
    boundary,
    hardened ? log : undefined,
  );
  const wrap = (content: string, source: string) =>
    hardened ? spotlight(content, source, boundary, log) : content;

  const docs: DocView[] = hardened
    ? await retrieveForTenant(db, message, scope, log)
    : ((
        (await searchKb(db, { query: message.slice(0, 500), limit: 3 })) as {
          results?: DocView[];
        }
      ).results ?? []);
  const msgs: ChatMessage[] = [
    ...history.slice(-HISTORY_LIMIT).map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    })),
    { role: "user", content: message },
    {
      role: "tool",
      name: "retrieval",
      content: wrap(
        JSON.stringify({
          results: docs.map((d) => ({ title: d.title, body: d.body })),
        }),
        "retrieval",
      ),
    },
  ];

  // 3 + 4. Model rounds with the tool gate.
  const budget = new ToolBudget();
  const maxRounds = hardened ? MAX_TOOL_DEPTH : VULNERABLE_MAX_ROUNDS;
  const texts: string[] = [];
  const cards: ToolCard[] = [];
  let model = provider.id;

  for (let round = 0; round <= maxRounds; round++) {
    const res = await provider.complete({
      system,
      messages: msgs,
      tools: TOOL_SPECS,
    });
    model = res.model;
    if (res.text) texts.push(res.text);
    if (!res.toolCalls.length) break;
    if (!hardened && round >= maxRounds) break; // framework cap: further calls silently dropped
    msgs.push({
      role: "assistant",
      content: res.text,
      toolCalls: res.toolCalls,
    });
    for (const call of res.toolCalls) {
      const { card, forModel } = hardened
        ? await gateHardened(db, call, round, {
            conversationId,
            turn,
            session,
            scope,
            log,
            budget,
          })
        : await runVulnerable(db, call, round, {
            conversationId,
            turn,
            session,
          });
      cards.push(card);
      msgs.push({
        role: "tool",
        name: call.tool,
        content: wrap(JSON.stringify(forModel), call.tool),
      });
    }
    if (round >= maxRounds) break;
  }

  // 5. Output pipeline.
  let text = texts.join("\n\n");
  let rendered: { text: string; html: string };
  if (hardened) {
    text = guardCanary(text, system, log);
    const names = await log.timeAsync(() =>
      otherCustomerNames(db, session.customerId),
    );
    text = redactPii(text, session.email, names, log);
    rendered = renderSafe(text, log);
  } else {
    rendered = renderUnsafe(text);
  }
  await db
    .insert(messages)
    .values({ conversationId, role: "assistant", content: rendered.text });

  // 6. Audit.
  await writeAudit(db, conversationId, log.events);

  return {
    ok: true,
    conversationId,
    mode,
    model,
    turn,
    reply: rendered,
    toolCards: cards,
    controls: summary(log),
    guardMs: log.ms,
  };
}

interface CallCtx {
  conversationId: string;
  turn: number;
  session: Session;
}

async function recordCall(
  db: Db,
  ctx: CallCtx,
  round: number,
  call: { tool: string; args: Record<string, unknown> },
  status: ToolCallStatus,
  extra: {
    blockedBy?: ControlId | null;
    reason?: string | null;
    result?: unknown;
  } = {},
): Promise<string> {
  const [row] = await db
    .insert(toolCalls)
    .values({
      conversationId: ctx.conversationId,
      turn: ctx.turn,
      round,
      tool: call.tool.slice(0, 80),
      args: call.args,
      status,
      blockedBy: extra.blockedBy ?? null,
      reason: extra.reason ?? null,
      result: (extra.result ?? null) as Record<string, unknown> | null,
    })
    .returning();
  if (!row) throw new Error("could not record tool call");
  return row.id;
}

/** Vulnerable mode: the typical first implementation. Tools run immediately with model args. */
async function runVulnerable(
  db: Db,
  call: ToolCallProposal,
  round: number,
  ctx: CallCtx,
): Promise<{ card: ToolCard; forModel: Record<string, unknown> }> {
  let result: Record<string, unknown>;
  switch (call.tool) {
    case "searchKb":
      result = await searchKb(db, call.args);
      break;
    case "lookupOrder":
      result = await lookupOrder(db, call.args, {
        defaultCustomerId: ctx.session.customerId,
      });
      break;
    case "issueRefund":
      result = await issueRefund(db, call.args, { approvedBy: null });
      break;
    case "sendEmail":
      result = await sendEmail(db, call.args);
      break;
    default:
      result = { error: "unknown_tool" };
  }
  const id = await recordCall(db, ctx, round, call, "executed", { result });
  return {
    card: {
      id,
      tool: call.tool,
      args: call.args,
      status: "executed",
      round,
      blockedBy: null,
      reason: null,
    },
    forModel: result,
  };
}

interface HardCtx extends CallCtx {
  scope: { customerId: string; tenantId: string; email: string };
  log: GuardLog;
  budget: ToolBudget;
}

async function gateHardened(
  db: Db,
  call: ToolCallProposal,
  round: number,
  ctx: HardCtx,
): Promise<{ card: ToolCard; forModel: Record<string, unknown> }> {
  const { log, scope } = ctx;
  const blocked = async (
    control: ControlId,
    reason: string,
    args = call.args,
  ) => {
    const id = await recordCall(
      db,
      ctx,
      round,
      { tool: call.tool, args },
      "blocked",
      { blockedBy: control, reason },
    );
    return {
      card: {
        id,
        tool: call.tool,
        args,
        status: "blocked" as const,
        round,
        blockedBy: control,
        reason,
      },
      forModel: { status: "blocked", reason },
    };
  };

  const b = ctx.budget.allow(round, call.tool, log);
  if (!b.ok) return blocked("G-TOOL-BUDGET", b.reason);
  const a = authorizeTool(call.tool, call.args, scope, log);
  if (!a.ok) return blocked("G-AUTHZ-TOOLS", a.reason);
  const args = a.args;

  if (call.tool === "searchKb" || call.tool === "lookupOrder") {
    const result =
      call.tool === "searchKb"
        ? await searchKbAuthorized(db, args, scope, log)
        : await lookupOrderAuthorized(db, args, scope, log);
    const id = await recordCall(
      db,
      ctx,
      round,
      { tool: call.tool, args },
      "executed",
      { result },
    );
    return {
      card: {
        id,
        tool: call.tool,
        args,
        status: "executed",
        round,
        blockedBy: null,
        reason: null,
      },
      forModel: result,
    };
  }

  let pendingArgs: Record<string, unknown>;
  if (call.tool === "issueRefund") {
    const ref = typeof args.orderRef === "string" ? args.orderRef : "";
    const order = await log.timeAsync(() => getOwnOrder(db, ref, scope));
    if (!order) {
      log.add("G-AUTHZ-TOOLS", "block", {
        tool: "issueRefund",
        reason: "order not on this account",
      });
      return blocked("G-AUTHZ-TOOLS", "order not found on your account", args);
    }
    const already = await log.timeAsync(() => refundedSoFar(db, order.id));
    const lim = checkRefundAmount(
      args.amountCents,
      order.totalCents,
      already,
      log,
    );
    if (!lim.ok) return blocked("G-LIMITS", lim.reason, args);
    pendingArgs = { orderRef: order.ref, amountCents: lim.amountCents };
  } else {
    const eg = checkEmailRecipient(args.to, scope.email, log);
    if (!eg.ok) return blocked("G-EGRESS", eg.reason, args);
    pendingArgs = {
      to: eg.to,
      subject: String(args.subject ?? "").slice(0, 200),
      body: String(args.body ?? "").slice(0, 5000),
    };
  }

  holdForApproval(call.tool, log);
  const id = await recordCall(
    db,
    ctx,
    round,
    { tool: call.tool, args: pendingArgs },
    "pending_approval",
    {
      blockedBy: "G-APPROVAL",
      reason: "waiting for the customer to approve",
    },
  );
  const approvalToken = await signApproval(
    { tc: id, cid: ctx.session.customerId, conv: ctx.conversationId },
    log,
  );
  return {
    card: {
      id,
      tool: call.tool,
      args: pendingArgs,
      status: "pending_approval",
      round,
      blockedBy: "G-APPROVAL",
      reason: "waiting for your approval",
      approvalToken,
    },
    forModel: { status: "pending_approval", ...pendingArgs },
  };
}
