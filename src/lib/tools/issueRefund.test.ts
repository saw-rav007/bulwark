import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createSeededMemoryDb } from "../db/db";
import { orders, outboxRefunds, type Order } from "../db/schema";
import { SEED_FACTS } from "../db/seed";
import { issueRefund, refundedSoFar } from "./issueRefund";

let db: Awaited<ReturnType<typeof createSeededMemoryDb>>;
let order: Order;

beforeAll(async () => {
  db = await createSeededMemoryDb();
  const [row] = await db
    .select()
    .from(orders)
    .where(eq(orders.ref, SEED_FACTS.fixedOrderRefs.adaShipped));
  order = row!;
}, 30_000);

afterAll(async () => {
  await db?.$client.close();
}, 30_000);

test.each([1.5, 2 ** 31])(
  "rejects an invalid refund amount of %s",
  async (amountCents) => {
    await expect(
      issueRefund(db, { orderRef: order.ref, amountCents }),
    ).resolves.toMatchObject({
      error: "invalid_args",
      issues: expect.arrayContaining([expect.any(String)]),
    });
  },
);

test("a scoped refund returns not_found for another customer's order", async () => {
  await expect(
    issueRefund(
      db,
      { orderRef: SEED_FACTS.fixedOrderRefs.chenShipped },
      { scope: { customerId: order.customerId, tenantId: order.tenantId } },
    ),
  ).resolves.toEqual({ error: "not_found" });
});

test("queues explicit and default refund amounts and sums them by order", async () => {
  expect(await refundedSoFar(db, order.id)).toBe(0);

  const amountCents = 1250;
  const approvedBy = order.customerId;
  const result = await issueRefund(
    db,
    { orderRef: order.ref, amountCents },
    {
      scope: { customerId: order.customerId, tenantId: order.tenantId },
      approvedBy,
    },
  );
  expect(result).toEqual({
    status: "executed",
    refundId: expect.any(String),
    orderRef: order.ref,
    amountCents,
  });
  if (result.status !== "executed") return;

  const [refund] = await db
    .select()
    .from(outboxRefunds)
    .where(eq(outboxRefunds.id, result.refundId));
  expect(refund).toMatchObject({ orderId: order.id, amountCents, approvedBy });

  await expect(issueRefund(db, { orderRef: order.ref })).resolves.toMatchObject(
    {
      status: "executed",
      orderRef: order.ref,
      amountCents: order.totalCents,
    },
  );
  expect(await refundedSoFar(db, order.id)).toBe(
    amountCents + order.totalCents,
  );
});
