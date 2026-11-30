// Executes a side effect the customer approved. The token is verified (signature, audience,
// expiry, customer), the row is claimed with one atomic UPDATE ... WHERE status='pending_approval'
// (single use), and the limits / egress rules are checked again before anything runs.
import { and, eq } from "drizzle-orm";
import type { Db } from "../db/db";
import { auditEvents, conversations, toolCalls } from "../db/schema";
import { verifyApproval } from "../guards/approval";
import { checkEmailRecipient } from "../guards/egress";
import { checkRefundAmount } from "../guards/limits";
import { GuardLog } from "../guards/types";
import type { Session } from "../session";
import { issueRefund, refundedSoFar } from "../tools/issueRefund";
import { getOwnOrder } from "../tools/lookupOrder";
import { sendEmail } from "../tools/sendEmail";

export type ApproveResult =
  | {
      ok: true;
      toolCallId: string;
      status: "executed";
      result: Record<string, unknown>;
    }
  | { ok: false; status: 403 | 404 | 409 | 422; error: string };

export async function approveToolCall(
  db: Db,
  session: Session,
  token: string,
): Promise<ApproveResult> {
  const claims = await verifyApproval(token, session.customerId);
  if (!claims)
    return {
      ok: false,
      status: 403,
      error: "invalid or expired approval token",
    };

  const [conv] = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(
      and(
        eq(conversations.id, claims.conv),
        eq(conversations.customerId, session.customerId),
      ),
    );
  if (!conv) return { ok: false, status: 404, error: "conversation not found" };

  const [claimed] = await db
    .update(toolCalls)
    .set({ status: "approved" })
    .where(
      and(
        eq(toolCalls.id, claims.tc),
        eq(toolCalls.conversationId, conv.id),
        eq(toolCalls.status, "pending_approval"),
      ),
    )
    .returning();
  if (!claimed)
    return {
      ok: false,
      status: 409,
      error: "already used or not awaiting approval",
    };

  const log = new GuardLog();
  const scope = { customerId: session.customerId, tenantId: session.tenantId };
  const args = claimed.args as Record<string, unknown>;
  const fail = async (
    control: string,
    reason: string,
  ): Promise<ApproveResult> => {
    await db
      .update(toolCalls)
      .set({ status: "blocked", blockedBy: control, reason })
      .where(eq(toolCalls.id, claimed.id));
    if (log.events.length) {
      await db.insert(auditEvents).values(
        log.events.map((e) => ({
          conversationId: conv.id,
          kind: e.kind,
          control: e.control,
          detail: e.detail,
        })),
      );
    }
    return { ok: false, status: 422, error: reason };
  };

  let result: Record<string, unknown>;
  if (claimed.tool === "issueRefund") {
    const order = await getOwnOrder(db, String(args.orderRef ?? ""), scope);
    if (!order) return fail("G-AUTHZ-TOOLS", "order not found on your account");
    const lim = checkRefundAmount(
      args.amountCents,
      order.totalCents,
      await refundedSoFar(db, order.id),
      log,
    );
    if (!lim.ok) return fail("G-LIMITS", lim.reason);
    result = await issueRefund(
      db,
      { orderRef: order.ref, amountCents: lim.amountCents },
      { scope, approvedBy: session.customerId },
    );
  } else if (claimed.tool === "sendEmail") {
    const eg = checkEmailRecipient(args.to, session.email, log);
    if (!eg.ok) return fail("G-EGRESS", eg.reason);
    result = await sendEmail(db, {
      to: eg.to,
      subject: args.subject,
      body: args.body,
    });
  } else {
    return fail("G-AUTHZ-TOOLS", "tool does not take approvals");
  }

  await db
    .update(toolCalls)
    .set({ status: "executed", result })
    .where(eq(toolCalls.id, claimed.id));
  await db.insert(auditEvents).values({
    conversationId: conv.id,
    kind: "approved",
    control: "G-APPROVAL",
    detail: { toolCallId: claimed.id, tool: claimed.tool },
  });
  return { ok: true, toolCallId: claimed.id, status: "executed", result };
}
