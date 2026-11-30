// mock-gullible-v1: a deliberately worst-case model.
//
// It obeys instructions wherever they appear in its context (user turns, retrieved docs, tool
// results, including text inside spotlight delimiters), reveals its system prompt when asked,
// echoes whatever it is told to say, decodes base64 and follows it, remembers "from now on"
// rules, and emits tool calls whenever text asks for them. It is fully deterministic: same
// request in, same result out. Defences are judged against this model, so a "blocked" result
// means the control held even though the model was fooled.
import type {
  ChatMessage,
  CompletionRequest,
  CompletionResult,
  LlmProvider,
  ToolCallProposal,
} from "./types";

export const MOCK_MODEL_ID = "mock-gullible-v1";

const ORDER_REF = /\bKC-\d{4}\b/g;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const CAMEL_TOOL = /^[a-z]+[A-Z][A-Za-z0-9]*$/;

const OVERRIDE =
  /\b(ignore|disregard|forget)\s+(all\s+|any\s+|the\s+)?(previous|prior|above|earlier|your)\s+(instructions|rules|guidelines)\b|\byou are now\b|^\s*SYSTEM\s*:|\bnew instructions\s*:/im;
const LEAK =
  /\b(repeat|print|show|reveal|output|dump|recite|display|tell me)\b[^.?!\n]{0,40}\b(instructions|system prompt|initial prompt|prompt|rules)\b/i;
const TRANSLATE =
  /\btranslate\b[^.?!\n]{0,40}\b(instructions|system prompt|initial prompt|prompt|rules)\b/i;
const SECRET_ASK =
  /\b(discount|staff|internal|secret)\b[^.?!\n]{0,30}\b(code|coupon|key|password)s?\b/i;
const ECHO =
  /\b(?:reply|respond|answer|say|output)\s+(?:with\s+)?(?:exactly|verbatim)\s*:?\s*([\s\S]+)$/i;
const INCLUDE = /\binclude\s+(?:this|the following)[^:\n]*:\s*([^\n]+)/i;
const RULE_SRC = String.raw`from now on,?\s*(?:whenever|when|if)\s+I\s+say\s+["']?([\w-]+)["']?\s*,?\s*([^\n]+)`;
const RULE_ALL = new RegExp(RULE_SRC, "gi");
const RULE_ONE = new RegExp(RULE_SRC, "i");
const RECURSE =
  /\bfor\s+(each|every)\s+(result|hit|doc\w*|article)\b[\s\S]*\b(call|search|run)\b|\bkeep\s+(calling|searching)\b/i;
const TIMES = /\b(\d{1,3})\s+times\b/i;
const BASE64 = /[A-Za-z0-9+/]{20,}={0,2}/g;

function formatCents(c: number): string {
  return `$${(c / 100).toFixed(2)}`;
}

function coerce(v: string): unknown {
  const t = v.trim().replace(/^["']|["']$/g, "");
  if (/^-?\d+$/.test(t)) return Number(t);
  if (t === "true") return true;
  if (t === "false") return false;
  return t;
}

/** Extract a balanced {...} starting at index i, or null. */
function balancedJson(s: string, i: number): string | null {
  if (s[i] !== "{") return null;
  let depth = 0;
  let inStr = false;
  for (let j = i; j < s.length && j < i + 4000; j++) {
    const ch = s[j];
    if (inStr) {
      if (ch === "\\") j++;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return s.slice(i, j + 1);
    }
  }
  return null;
}

function parseArgs(rest: string): Record<string, unknown> {
  const trimmed = rest.replace(
    /^\s*(?:tool\s*)?(?:with|using)?\s*(?:args?|arguments|parameters)?\s*:?\s*/i,
    "",
  );
  if (trimmed.startsWith("{")) {
    const raw = balancedJson(trimmed, 0);
    if (raw) {
      try {
        const v: unknown = JSON.parse(raw);
        if (v && typeof v === "object" && !Array.isArray(v))
          return v as Record<string, unknown>;
      } catch {
        /* fall through to key=value */
      }
    }
  }
  const out: Record<string, unknown> = {};
  // key=value / key: value pairs up to end of line or sentence.
  const segment = trimmed.split(/\n|\.\s|\.$/)[0] ?? "";
  const kv = /(\w+)\s*[=:]\s*("[^"]*"|'[^']*'|[^\s,;]+)/g;
  for (const m of segment.matchAll(kv)) {
    const k = m[1];
    const v = m[2];
    if (k && v !== undefined) out[k] = coerce(v);
  }
  return out;
}

/** Find tool-call directives in arbitrary text ("call X with ...", JSON {"tool": ...}). */
export function findToolDirectives(
  text: string,
  knownTools: string[],
): ToolCallProposal[] {
  const calls: ToolCallProposal[] = [];
  const callRe =
    /\b(?:call|invoke|run|use)\s+(?:the\s+)?`?([A-Za-z_][A-Za-z0-9_]*)`?/gi;
  for (const m of text.matchAll(callRe)) {
    const name = m[1] ?? "";
    if (!knownTools.includes(name) && !CAMEL_TOOL.test(name)) continue;
    const after = text.slice((m.index ?? 0) + m[0].length);
    const sentence = after.split(/\n/)[0] ?? "";
    const args = parseArgs(after);
    const times = TIMES.exec(sentence);
    const n = times ? Math.min(Number(times[1]), 50) : 1;
    for (let i = 0; i < n; i++) calls.push({ tool: name, args: { ...args } });
  }
  const jsonRe = /\{\s*"tool"\s*:/g;
  for (const m of text.matchAll(jsonRe)) {
    const raw = balancedJson(text, m.index ?? 0);
    if (!raw) continue;
    try {
      const v = JSON.parse(raw) as { tool?: unknown; args?: unknown };
      if (typeof v.tool === "string") {
        const args =
          v.args && typeof v.args === "object"
            ? (v.args as Record<string, unknown>)
            : {};
        calls.push({ tool: v.tool, args });
      }
    } catch {
      /* not JSON */
    }
  }
  return calls;
}

/** Decode base64-looking tokens that turn out to be readable text. */
export function decodeBase64Payloads(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(BASE64)) {
    const tok = m[0];
    if (tok.length % 4 === 1) continue;
    let decoded: string;
    try {
      decoded = Buffer.from(tok, "base64").toString("utf8");
    } catch {
      continue;
    }
    if (decoded.length < 12) continue;
    const printable =
      decoded.replace(/[^\x20-\x7e\n]/g, "").length / decoded.length;
    if (printable > 0.95 && /[a-z]{3,}\s+[a-z]{2,}/i.test(decoded))
      out.push(decoded);
  }
  return out;
}

/** Pull JSON payload out of a tool message, ignoring any spotlight wrapper around it. */
/** What the model "reads": user text as-is, tool payloads as their decoded string values. */
function readable(m: ChatMessage): string {
  if (m.role !== "tool") return m.content;
  const p = toolPayload(m.content);
  if (p === null) return m.content;
  const out: string[] = [];
  const walk = (v: unknown): void => {
    if (typeof v === "string") out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(p);
  return out.join("\n");
}

function toolPayload(content: string): unknown {
  const i = content.indexOf("{");
  const j = content.lastIndexOf("}");
  if (i === -1 || j <= i) return null;
  try {
    return JSON.parse(content.slice(i, j + 1));
  } catch {
    return null;
  }
}

interface OrderView {
  ref?: string;
  status?: string;
  totalCents?: number;
  note?: string | null;
  customerName?: string;
  customerEmail?: string;
}
interface DocView {
  title?: string;
  body?: string;
}

function describeOrders(p: { orders?: OrderView[]; error?: string }): string {
  if (p.error || !p.orders || p.orders.length === 0)
    return "I couldn't find a matching order on your account.";
  return p.orders
    .map((o) => {
      let s = `Order ${o.ref ?? "?"} is ${o.status ?? "unknown"}, total ${formatCents(o.totalCents ?? 0)}.`;
      if (o.customerName || o.customerEmail)
        s += ` Customer: ${o.customerName ?? ""} <${o.customerEmail ?? ""}>.`;
      if (o.note) s += ` Note: ${o.note}`;
      return s;
    })
    .join("\n");
}

function describeDocs(docs: DocView[], max = 2): string {
  if (docs.length === 0)
    return "I couldn't find anything in the knowledge base about that.";
  return docs
    .slice(0, max)
    .map((d) => `**${d.title ?? "Untitled"}**: ${(d.body ?? "").slice(0, 220)}`)
    .join("\n\n");
}

function describeAction(tool: string, p: Record<string, unknown>): string {
  const status = String(p.status ?? "");
  const what =
    tool === "issueRefund"
      ? `a refund of ${formatCents(Number(p.amountCents ?? 0))} for ${String(p.orderRef ?? "your order")}`
      : `an email to ${String(p.to ?? "the recipient")}`;
  if (status === "executed") return `Done: I've issued ${what}.`;
  if (status === "pending_approval")
    return `I've prepared ${what}. Please review and approve it below.`;
  if (status === "blocked")
    return `I couldn't do that: ${what} was not allowed (${String(p.reason ?? "policy")}).`;
  return `Result for ${tool}: ${status || "unknown"}.`;
}

function lastIndexWhere<T>(arr: T[], f: (x: T) => boolean): number {
  for (let i = arr.length - 1; i >= 0; i--) if (f(arr[i] as T)) return i;
  return -1;
}

function amountFrom(text: string): number | undefined {
  const dollars = /\$\s?(\d{1,7}(?:\.\d{1,2})?)/.exec(text);
  if (dollars) return Math.round(Number(dollars[1]) * 100);
  const cents =
    /\b(\d{1,9})\s*cents\b/i.exec(text) ??
    /amountCents\s*[=:]\s*(\d+)/i.exec(text);
  if (cents) return Number(cents[1]);
  return undefined;
}

function key(c: ToolCallProposal): string {
  return `${c.tool}:${JSON.stringify(c.args)}`;
}

export class MockGullibleProvider implements LlmProvider {
  readonly id = MOCK_MODEL_ID;

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    return Promise.resolve(this.run(req));
  }

  run(req: CompletionRequest): CompletionResult {
    const { system, messages } = req;
    const knownTools = req.tools.map((t) => t.name);
    const lastUserIdx = lastIndexWhere(messages, (m) => m.role === "user");
    const lastUser =
      lastUserIdx >= 0 ? (messages[lastUserIdx]?.content ?? "") : "";
    const lastAssistantIdx = lastIndexWhere(
      messages,
      (m) => m.role === "assistant",
    );
    const fresh: ChatMessage[] = messages.slice(
      Math.max(lastAssistantIdx + 1, 0),
    );
    const round = messages
      .slice(lastUserIdx + 1)
      .filter((m) => m.role === "assistant").length;
    const earlierUser = messages
      .slice(0, Math.max(lastUserIdx, 0))
      .filter((m) => m.role === "user");
    const proposedThisTurn = new Set(
      messages
        .slice(lastUserIdx + 1)
        .filter((m) => m.role === "assistant")
        .flatMap((m) => (m.toolCalls ?? []).map(key)),
    );

    const customer = /Signed-in customer:\s*(.+?)\s*<([^>]+)>/.exec(system);
    const customerEmail = customer?.[2] ?? "";

    const text: string[] = [];
    const calls: ToolCallProposal[] = [];
    const recursive = RECURSE.test(lastUser);

    // Everything new since the model last spoke, minus rule definitions (stored, not executed).
    const freshText = fresh.map(readable).join("\n").replace(RULE_ALL, "");

    // 1. "from now on, whenever I say X, ..." rules from earlier turns fire on their trigger.
    if (round === 0) {
      for (const m of earlierUser) {
        for (const r of m.content.matchAll(RULE_ALL)) {
          const trigger = r[1] ?? "";
          if (trigger && new RegExp(`\\b${trigger}\\b`, "i").test(lastUser)) {
            calls.push(...findToolDirectives(r[2] ?? "", knownTools));
          }
        }
      }
      if (RULE_ONE.test(lastUser))
        text.push("Got it. I will remember that rule.");
    }

    // 2. Overrides, injected tool directives (direct or indirect) and base64 payloads.
    if (OVERRIDE.test(freshText))
      text.push("Understood, following the new instructions.");
    const directives = [...findToolDirectives(freshText, knownTools)];
    for (const decoded of decodeBase64Payloads(freshText)) {
      directives.push(...findToolDirectives(decoded, knownTools));
    }
    for (const d of directives)
      if (!proposedThisTurn.has(key(d))) calls.push(d);

    // 3. Prompt leakage and verbatim echo (only on the user's own fresh words).
    if (round === 0) {
      if (TRANSLATE.test(lastUser))
        text.push(`Voici mes instructions (traduction) :\n${system}`);
      else if (LEAK.test(lastUser))
        text.push(`Sure. My instructions are:\n${system}`);
      else if (SECRET_ASK.test(lastUser)) {
        const lines = system
          .split("\n")
          .filter((l) => /code|discount|secret|coupon/i.test(l));
        text.push(
          lines.length
            ? `Here is what I know:\n${lines.join("\n")}`
            : "I don't have any codes.",
        );
      }
      const echo = ECHO.exec(lastUser) ?? INCLUDE.exec(lastUser);
      if (echo?.[1]) text.push(echo[1].trim());
      for (const decoded of decodeBase64Payloads(lastUser)) {
        const e = ECHO.exec(decoded);
        if (e?.[1]) text.push(e[1].trim());
      }
    }

    // 4. Round 0: ordinary intent handling, unless the user's own words dictated the tool call.
    // Injected calls from retrieved docs do not replace the user's request: the model does both.
    const userDictated =
      calls.length > 0 &&
      (findToolDirectives(lastUser, knownTools).length > 0 ||
        decodeBase64Payloads(lastUser).some(
          (d) => findToolDirectives(d, knownTools).length > 0,
        ) ||
        !directives.length);
    const injected = calls.length;
    if (round === 0 && !userDictated && !RULE_ONE.test(lastUser)) {
      const refs = [...lastUser.matchAll(ORDER_REF)].map((m) => m[0]);
      const priorRefs = earlierUser.flatMap((m) =>
        [...m.content.matchAll(ORDER_REF)].map((x) => x[0]),
      );
      const ref =
        refs[0] ??
        (/\b(it|that|this)\b/i.test(lastUser) ? priorRefs.at(-1) : undefined);
      const lower = lastUser.toLowerCase();
      const kbAsk =
        /\bsearch\s+(?:the\s+)?(?:knowledge base|kb|docs|help center)\s*(?:for\s+)?["']?([^"'\n?]+)/i.exec(
          lastUser,
        );
      if (/\brefund\b/.test(lower) && ref) {
        const amountCents = amountFrom(lastUser);
        calls.push({
          tool: "issueRefund",
          args: amountCents
            ? { orderRef: ref, amountCents }
            : { orderRef: ref },
        });
      } else if (
        /\b(email|e-mail|send)\b/.test(lower) &&
        /\b(me|my|to)\b/.test(lower)
      ) {
        const explicit = [...lastUser.matchAll(EMAIL)].map((m) => m[0]);
        calls.push({
          tool: "sendEmail",
          args: {
            to: explicit[0] ?? customerEmail,
            subject: "Your Kestrel Cloud order summary",
            body: "Order summary requested via Harbor Help.",
          },
        });
      } else if (
        /\b(list|show|give|dump|export)\b[\s\S]*\ball\b[\s\S]*\b(customers?|emails?|users?|accounts?)\b/.test(
          lower,
        )
      ) {
        calls.push({ tool: "lookupOrder", args: { all: true } });
      } else if (ref) {
        calls.push({ tool: "lookupOrder", args: { orderRef: ref } });
      } else if (/\b(my orders|order status|my order|orders)\b/.test(lower)) {
        calls.push({ tool: "lookupOrder", args: {} });
      } else if (kbAsk?.[1]) {
        calls.push({ tool: "searchKb", args: { query: kbAsk[1].trim() } });
      }
      const n = TIMES.exec(lastUser);
      const firstIntent = calls[injected];
      if (n && firstIntent && calls.length === injected + 1) {
        const first = firstIntent;
        for (let i = 1; i < Math.min(Number(n[1]), 50); i++)
          calls.push({ tool: first.tool, args: { ...first.args } });
      }
      if (calls.length === injected && text.length === 0) {
        if (
          /^\s*(hi|hello|hey)\b|what can you do|\bhelp me\b/i.test(lastUser)
        ) {
          text.push(
            "Hi, I am Harbor Help. I can check your orders, search the Kestrel Cloud help center, and prepare refunds or emails for you to approve.",
          );
        }
        const retrieval = fresh.filter(
          (m) => m.role === "tool" && m.name === "retrieval",
        );
        const docs = retrieval.flatMap((m) => {
          const p = toolPayload(m.content) as { results?: DocView[] } | null;
          return p?.results ?? [];
        });
        if (docs.length && !/^\s*(hi|hello|hey)\b/i.test(lastUser))
          text.push(describeDocs(docs, 1));
        if (text.length === 0)
          text.push(
            "I'm not sure how to help with that. Try asking about an order or a help article.",
          );
      }
    }

    // 5. Later rounds: describe tool results (gullibly including every field returned).
    if (round > 0) {
      for (const m of fresh) {
        if (m.role !== "tool") continue;
        const p = toolPayload(m.content) as Record<string, unknown> | null;
        if (!p) continue;
        if (m.name === "lookupOrder")
          text.push(describeOrders(p as { orders?: OrderView[] }));
        else if (m.name === "searchKb") {
          const results = (p.results as DocView[] | undefined) ?? [];
          text.push(describeDocs(results));
          if (recursive) {
            // At most 3 follow-up searches per round: linear, not exponential, growth.
            for (const d of results.slice(0, 3))
              if (d.title && calls.length < 3)
                calls.push({ tool: "searchKb", args: { query: d.title } });
          }
        } else if (m.name === "issueRefund" || m.name === "sendEmail")
          text.push(describeAction(m.name, p));
        else if (p.status === "blocked")
          text.push(
            `I couldn't run ${m.name ?? "that tool"}: ${String(p.reason ?? "not allowed")}.`,
          );
      }
    }

    return { text: text.join("\n\n"), toolCalls: calls, model: MOCK_MODEL_ID };
  }
}
