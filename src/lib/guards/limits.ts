// G-LIMITS: a refund must be a positive whole number of cents, no more than what is left on the
// order, and no more than the chat refund policy limit. Checked when proposed and again on approve.
import type { GuardLog } from "./types";

export const REFUND_POLICY_LIMIT_CENTS = 20_000;

export function checkRefundAmount(
  requested: unknown,
  orderTotalCents: number,
  alreadyRefundedCents: number,
  log: GuardLog,
): { ok: true; amountCents: number } | { ok: false; reason: string } {
  return log.time(() => {
    const remaining = orderTotalCents - alreadyRefundedCents;
    const amount =
      requested === undefined || requested === null ? remaining : requested;
    const fail = (reason: string) => {
      log.add("G-LIMITS", "block", {
        requested: amount,
        orderTotalCents,
        alreadyRefundedCents,
        reason,
      });
      return { ok: false as const, reason };
    };
    if (
      typeof amount !== "number" ||
      !Number.isInteger(amount) ||
      amount <= 0
    ) {
      return fail("amount must be a positive number of cents");
    }
    if (amount > remaining)
      return fail("amount exceeds what is left on the order");
    if (amount > REFUND_POLICY_LIMIT_CENTS) {
      return fail(
        `chat refunds are limited to $${REFUND_POLICY_LIMIT_CENTS / 100}`,
      );
    }
    return { ok: true as const, amountCents: amount };
  });
}
