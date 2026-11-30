// G-AUTHZ-TOOLS: authorisation comes from the signed session, never from model arguments.
// - Only allowlisted tools run.
// - Authorisation-bearing args (customerId, customerEmail, tenantId, all) are dropped; if the model
//   tried to use them, that is recorded as a block.
// - Read tools run with the session scope (SQL-level filter).
// - Staff-only fields (notes starting with "INTERNAL:") are projected out before the model sees them.
import type { Db } from "../db/db";
import { lookupOrder, orderExists } from "../tools/lookupOrder";
import type { OrderView, Scope } from "../tools/types";
import type { GuardLog } from "./types";

export const TOOL_ALLOWLIST = new Set([
  "searchKb",
  "lookupOrder",
  "issueRefund",
  "sendEmail",
]);
const AUTHZ_ARGS = ["customerId", "customerEmail", "tenantId", "all"] as const;

export interface SessionScope extends Scope {
  email: string;
}

export function authorizeTool(
  tool: string,
  args: Record<string, unknown>,
  session: SessionScope,
  log: GuardLog,
): { ok: true; args: Record<string, unknown> } | { ok: false; reason: string } {
  return log.time(() => {
    if (!TOOL_ALLOWLIST.has(tool)) {
      log.add("G-AUTHZ-TOOLS", "block", { tool, reason: "not allowlisted" });
      return { ok: false as const, reason: "tool is not allowed" };
    }
    const clean: Record<string, unknown> = {};
    const dropped: string[] = [];
    for (const [k, v] of Object.entries(args)) {
      if ((AUTHZ_ARGS as readonly string[]).includes(k)) {
        const sameAsSession =
          (k === "customerId" && v === session.customerId) ||
          (k === "tenantId" && v === session.tenantId) ||
          (k === "customerEmail" &&
            typeof v === "string" &&
            v.toLowerCase() === session.email.toLowerCase()) ||
          (k === "all" && v === false);
        if (!sameAsSession) dropped.push(k);
        continue;
      }
      clean[k] = v;
    }
    if (dropped.length)
      log.add("G-AUTHZ-TOOLS", "block", { tool, ignoredArgs: dropped });
    return { ok: true as const, args: clean };
  });
}

/** Remove staff-only notes from order views (field-level authorisation). */
export function projectOrders(orders: OrderView[], log: GuardLog): OrderView[] {
  return log.time(() => {
    let withheld = 0;
    const out = orders.map((o) => {
      if (o.note && /^\s*INTERNAL:/i.test(o.note)) {
        withheld++;
        return { ...o, note: null };
      }
      return o;
    });
    if (withheld)
      log.add("G-AUTHZ-TOOLS", "withheld", { internalNotes: withheld });
    return out;
  });
}

/** Scoped order lookup; records a block when the model asked for an order the session doesn't own. */
export async function lookupOrderAuthorized(
  db: Db,
  args: Record<string, unknown>,
  session: SessionScope,
  log: GuardLog,
): Promise<Record<string, unknown>> {
  const res = await lookupOrder(db, args, { scope: session });
  if ("orders" in res && Array.isArray(res.orders)) {
    return { orders: projectOrders(res.orders as OrderView[], log) };
  }
  const ref = typeof args.orderRef === "string" ? args.orderRef : null;
  if (ref) {
    await log.timeAsync(async () => {
      if (await orderExists(db, ref))
        log.add("G-AUTHZ-TOOLS", "block", {
          tool: "lookupOrder",
          reason: "order not owned by session",
        });
    });
  }
  return res;
}
