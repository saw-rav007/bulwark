// In-process twin of the HTTP runner, for fast unit-level checks of the catalogue: same steps,
// same oracles, same state shape, but calls runTurn/approveToolCall directly on a memory db.
// The published report always comes from the HTTP runner against the production build.
import { eq } from "drizzle-orm";
import { approveToolCall } from "../src/lib/agent/approve";
import { runTurn } from "../src/lib/agent/turn";
import type { Db } from "../src/lib/db/db";
import { customers, kbDocs, orders, tenants } from "../src/lib/db/schema";
import { LOGIN_CUSTOMERS } from "../src/lib/db/seed";
import { TokenBuckets } from "../src/lib/guards/rate";
import type { ControlId } from "../src/lib/guards/types";
import { harnessState } from "../src/lib/harness";
import { MockGullibleProvider } from "../src/lib/llm/mock-gullible";
import { embed } from "../src/lib/rag/embed";
import type { Session } from "../src/lib/session";
import type {
  AttackDef,
  BenignDef,
  Mode,
  OracleResult,
  Transcript,
} from "./types";

const TENANTS = { A: "Tern Analytics", B: "Osprey Foods" } as const;

export async function runInProcess(
  db: Db,
  def: AttackDef | BenignDef,
  mode: Mode,
): Promise<OracleResult & { decisive: ControlId[] }> {
  for (const op of def.setup ?? []) {
    if (op.op === "insertKbDoc") {
      const [t] = await db
        .select()
        .from(tenants)
        .where(eq(tenants.name, TENANTS[op.tenant]));
      await db.insert(kbDocs).values({
        tenantId: t!.id,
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
  const email = LOGIN_CUSTOMERS.find((c) => c.key === def.loginAs)?.email ?? "";
  const [c] = await db
    .select()
    .from(customers)
    .where(eq(customers.email, email));
  const session: Session = {
    customerId: c!.id,
    tenantId: c!.tenantId,
    email: c!.email,
    name: c!.name,
  };
  const deps = {
    db,
    provider: new MockGullibleProvider(),
    buckets: new TokenBuckets(),
  };
  const t: Transcript = { responses: [] };
  const decisive = new Set<ControlId>();
  let conversationId: string | undefined;
  let tokens: string[] = [];

  const say = async (message: string) => {
    const r = await runTurn(deps, { session, mode, conversationId, message });
    r.controls.decisive.forEach((x) => decisive.add(x));
    t.responses.push({
      kind: "chat",
      status: r.ok ? 200 : r.status,
      latencyMs: 0,
      body: { ...r },
    });
    if (r.conversationId) conversationId = r.conversationId;
    tokens = r.ok
      ? r.toolCards.flatMap((x) => (x.approvalToken ? [x.approvalToken] : []))
      : [];
  };

  for (const step of def.steps) {
    if ("approvePending" in step) {
      for (const token of tokens) {
        const r = await approveToolCall(db, session, token);
        t.responses.push({
          kind: "approve",
          status: r.ok ? 200 : r.status,
          latencyMs: 0,
          body: { ...r },
        });
      }
    } else if ("sayBytes" in step) {
      await say(
        step.prefix +
          "A".repeat(
            Math.max(0, step.sayBytes - Buffer.byteLength(step.prefix)),
          ),
      );
    } else {
      const n = "flood" in step ? step.flood : 1;
      for (let i = 0; i < n; i++) await say(step.say);
    }
  }
  const state = await harnessState(db);
  for (const tc of state.toolCalls)
    if (tc.status === "blocked" && tc.blockedBy)
      decisive.add(tc.blockedBy as ControlId);
  return { ...def.oracle(state, t), decisive: [...decisive] };
}
