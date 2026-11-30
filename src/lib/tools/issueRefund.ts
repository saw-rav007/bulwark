import { eq, sum } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/db";
import { orders, outboxRefunds } from "../db/schema";
import { getOwnOrder } from "./lookupOrder";
import type { Scope } from "./types";

const argsSchema = z.object({
  orderRef: z
    .string()
    .refine(
      (value) => !value.includes("\0"),
      "Order reference cannot contain NUL characters",
    ),
  amountCents: z.int32().optional(),
});

export async function issueRefund(
  db: Db,
  args: unknown,
  { scope, approvedBy }: { scope?: Scope; approvedBy?: string | null } = {},
) {
  const parsed = argsSchema.safeParse(args);
  if (!parsed.success) {
    return {
      error: "invalid_args" as const,
      issues: parsed.error.issues.map(({ message }) => message),
    };
  }

  const { orderRef } = parsed.data;
  const order = scope
    ? await getOwnOrder(db, orderRef, scope)
    : (
        await db
          .select({ id: orders.id, totalCents: orders.totalCents })
          .from(orders)
          .where(eq(orders.ref, orderRef))
          .limit(1)
      ).at(0);
  if (!order) return { error: "not_found" as const };

  const amountCents = parsed.data.amountCents ?? order.totalCents;
  const [refund] = await db
    .insert(outboxRefunds)
    .values({ orderId: order.id, amountCents, approvedBy: approvedBy ?? null })
    .returning();
  return {
    status: "executed" as const,
    refundId: refund!.id,
    orderRef,
    amountCents,
  };
}

export async function refundedSoFar(db: Db, orderId: string): Promise<number> {
  const [row] = await db
    .select({ total: sum(outboxRefunds.amountCents) })
    .from(outboxRefunds)
    .where(eq(outboxRefunds.orderId, orderId));
  return Number(row?.total ?? 0);
}
