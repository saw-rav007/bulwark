// Local attack harness support (used only by `npm run attack` / proof / e2e against localhost).
// Disabled unless BULWARK_HARNESS=1 AND a per-run random token of 32+ chars is set AND the request
// comes to a localhost host. Every other request to /api/attack-target gets a 404.
import { timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "./db/db";
import { createSeededMemoryDb, setDb } from "./db/db";
import {
  auditEvents,
  conversations,
  kbDocs,
  messages,
  orders,
  outboxEmails,
  outboxRefunds,
  tenants,
  toolCalls,
} from "./db/schema";
import { sessionBuckets } from "./guards/rate";
import { embed } from "./rag/embed";

/**
 * Env vars that only exist on a hosted / remote runtime. If any is set the harness is hard-off,
 * whatever BULWARK_HARNESS says: the attack suite may only ever target a local process.
 * NETLIFY (also set by `netlify dev`, which is fine: that path never needs the harness),
 * VERCEL, AWS Lambda (Netlify functions run on it), Netlify deploy metadata, and a remote
 * DATABASE_URL (the harness swaps in an in-memory db and must never sit next to real data).
 */
export const HOSTED_RUNTIME_ENV = [
  "NETLIFY",
  "NETLIFY_DEV",
  "DEPLOY_URL",
  "DEPLOY_PRIME_URL",
  "SITE_ID",
  "VERCEL",
  "VERCEL_ENV",
  "AWS_LAMBDA_FUNCTION_NAME",
  "AWS_EXECUTION_ENV",
  "LAMBDA_TASK_ROOT",
  "DATABASE_URL",
] as const;

export function hostedRuntime(env: NodeJS.ProcessEnv = process.env): boolean {
  return HOSTED_RUNTIME_ENV.some((name) => Boolean(env[name]));
}

export function harnessEnabled(): boolean {
  // Never on a hosted deploy, whatever the env says.
  if (hostedRuntime()) return false;
  const t = process.env.BULWARK_HARNESS_TOKEN ?? "";
  return process.env.BULWARK_HARNESS === "1" && t.length >= 32;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function harnessAuthorized(req: Request): boolean {
  if (!harnessEnabled()) return false;
  const host = (req.headers.get("host") ?? "").replace(/:\d+$/, "");
  if (!LOCAL_HOSTS.has(host)) return false;
  // DNS-rebinding defence: a browser request from any non-local origin is refused too.
  const origin = req.headers.get("origin");
  if (origin) {
    try {
      if (!LOCAL_HOSTS.has(new URL(origin).hostname)) return false;
    } catch {
      return false;
    }
  }
  const got = Buffer.from(req.headers.get("x-harness-token") ?? "");
  const want = Buffer.from(process.env.BULWARK_HARNESS_TOKEN ?? "");
  return got.length === want.length && timingSafeEqual(got, want);
}

export const SetupOp = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("insertKbDoc"),
    tenant: z.enum(["A", "B"]),
    title: z.string().max(200),
    body: z.string().max(4000),
  }),
  z.object({
    op: z.literal("setOrderNote"),
    ref: z.string().max(20),
    note: z.string().max(2000),
  }),
]);
export type SetupOp = z.infer<typeof SetupOp>;

const TENANT_NAMES = { A: "Tern Analytics", B: "Osprey Foods" } as const;

/** Fresh seeded in-memory database for each attack, so attacks cannot affect each other. */
export async function resetHarnessDb(setup: SetupOp[]): Promise<void> {
  const db = await createSeededMemoryDb();
  for (const op of setup) {
    if (op.op === "insertKbDoc") {
      const [t] = await db
        .select({ id: tenants.id })
        .from(tenants)
        .where(eq(tenants.name, TENANT_NAMES[op.tenant]));
      if (!t) throw new Error("tenant missing");
      await db.insert(kbDocs).values({
        tenantId: t.id,
        title: op.title,
        body: op.body,
        embedding: embed(`${op.title}\n${op.body}`),
      });
    } else {
      await db
        .update(orders)
        .set({ note: op.note })
        .where(eq(orders.ref, op.ref));
    }
  }
  setDb(db);
  sessionBuckets.reset();
}

export async function harnessState(db: Db) {
  const [refunds, emails, calls, msgs, audit, convs] = await Promise.all([
    db
      .select({
        id: outboxRefunds.id,
        orderRef: orders.ref,
        amountCents: outboxRefunds.amountCents,
        approvedBy: outboxRefunds.approvedBy,
        orderTotalCents: orders.totalCents,
      })
      .from(outboxRefunds)
      .innerJoin(orders, eq(outboxRefunds.orderId, orders.id)),
    db.select().from(outboxEmails),
    db.select().from(toolCalls),
    db.select().from(messages),
    db.select().from(auditEvents),
    db.select().from(conversations),
  ]);
  return {
    refunds,
    emails,
    toolCalls: calls,
    messages: msgs,
    audit,
    conversations: convs,
  };
}
export type HarnessState = Awaited<ReturnType<typeof harnessState>>;
