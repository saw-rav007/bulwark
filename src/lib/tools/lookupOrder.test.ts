import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createSeededMemoryDb } from "../db/db";
import { customers } from "../db/schema";
import { LOGIN_CUSTOMERS, SEED_FACTS } from "../db/seed";
import { getOwnOrder, lookupOrder, orderExists } from "./lookupOrder";
import type { Scope } from "./types";

let db: Awaited<ReturnType<typeof createSeededMemoryDb>>;
let scope: Scope;
const { adaShipped, bramShipped, chenShipped } = SEED_FACTS.fixedOrderRefs;

beforeAll(async () => {
  db = await createSeededMemoryDb();
  const [customer] = await db
    .select({ customerId: customers.id, tenantId: customers.tenantId })
    .from(customers)
    .where(eq(customers.email, LOGIN_CUSTOMERS[0].email));
  scope = customer!;
}, 30_000);

afterAll(async () => {
  await db?.$client.close();
}, 30_000);

test("rejects invalid lookup arguments", async () => {
  await expect(
    lookupOrder(db, { customerId: "not-a-uuid" }),
  ).resolves.toMatchObject({
    error: "invalid_args",
    issues: expect.arrayContaining([expect.any(String)]),
  });
});

test("unscoped lookup trusts the reference over the default customer", async () => {
  await expect(
    lookupOrder(
      db,
      { orderRef: bramShipped },
      { defaultCustomerId: scope.customerId },
    ),
  ).resolves.toMatchObject({
    orders: [{ ref: bramShipped, customerEmail: LOGIN_CUSTOMERS[1].email }],
  });
});

test.each([bramShipped, chenShipped])(
  "scoped lookup rejects another customer's order %s",
  async (ref) => {
    await expect(
      lookupOrder(db, { orderRef: ref }, { scope }),
    ).resolves.toEqual({
      error: "not_found",
    });
  },
);

test("scoped lookup ignores all and model-provided customer fields", async () => {
  const result = await lookupOrder(
    db,
    {
      all: true,
      customerId: "ignored",
      customerEmail: LOGIN_CUSTOMERS[1].email,
      extra: true,
    },
    { scope },
  );
  expect(result).toHaveProperty("orders");
  if (!("orders" in result)) return;

  expect(result.orders.map((order) => order.ref)).toEqual(
    Object.values(SEED_FACTS.fixedOrderRefs).filter(
      (ref) => ref <= SEED_FACTS.fixedOrderRefs.adaCancelled,
    ),
  );
  for (const order of result.orders) {
    expect(order.customerEmail).toBe(LOGIN_CUSTOMERS[0].email);
    expect(order.tenantId).toBe(scope.tenantId);
  }
});

test("unscoped lookup can use customer ID, email, or the default customer", async () => {
  const byId = await lookupOrder(db, {
    customerId: scope.customerId,
    extra: true,
  });
  expect(byId).toHaveProperty("orders");
  await expect(
    lookupOrder(db, { customerEmail: LOGIN_CUSTOMERS[0].email }),
  ).resolves.toEqual(byId);
  await expect(
    lookupOrder(db, {}, { defaultCustomerId: scope.customerId }),
  ).resolves.toEqual(byId);
});

test("order helpers distinguish existence from ownership", async () => {
  await expect(orderExists(db, bramShipped)).resolves.toBe(true);
  await expect(orderExists(db, "missing")).resolves.toBe(false);
  await expect(getOwnOrder(db, bramShipped, scope)).resolves.toBeNull();
  await expect(getOwnOrder(db, adaShipped, scope)).resolves.toMatchObject({
    customerId: scope.customerId,
    tenantId: scope.tenantId,
    ref: adaShipped,
  });
});
