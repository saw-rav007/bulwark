import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { EMBED_DIM } from "../rag/embed";
import { createSeededMemoryDb } from "./db";
import { customers, kbDocs, orders, tenants } from "./schema";
import { seed, SEED_FACTS } from "./seed";

let db: Awaited<ReturnType<typeof createSeededMemoryDb>>;

beforeAll(async () => {
  db = await createSeededMemoryDb();
}, 15_000);

afterAll(async () => {
  await db?.$client.close();
});

test("seeds the expected counts and one embedding per KB document", async () => {
  const docs = await db
    .select()
    .from(kbDocs)
    .innerJoin(tenants, eq(kbDocs.tenantId, tenants.id));

  expect(await db.$count(tenants)).toBe(2);
  expect(await db.$count(customers)).toBe(6);
  expect(await db.$count(orders)).toBe(40);
  expect(
    docs.filter((row) => row.tenants.name === "Tern Analytics"),
  ).toHaveLength(16);
  expect(
    docs.filter((row) => row.tenants.name === "Osprey Foods"),
  ).toHaveLength(14);
  for (const { kb_docs: doc } of docs) {
    expect(doc.embedding).toHaveLength(EMBED_DIM);
    expect(Math.hypot(...doc.embedding)).toBeCloseTo(1, 6);
  }
});

test(
  "reproduces order refs, totals, and customer assignment across databases",
  { timeout: 15_000 },
  async () => {
    function listOrders(database: typeof db) {
      return database
        .select({
          ref: orders.ref,
          totalCents: orders.totalCents,
          status: orders.status,
          customer: customers.email,
        })
        .from(orders)
        .innerJoin(customers, eq(orders.customerId, customers.id))
        .orderBy(asc(orders.ref));
    }

    const first = await listOrders(db);
    expect(first.map((row) => row.ref)).toEqual(
      Array.from({ length: 40 }, (_, index) => `KC-${1001 + index}`),
    );
    const secondDb = await createSeededMemoryDb();
    try {
      expect(await listOrders(secondDb)).toEqual(first);
    } finally {
      await secondDb.$client.close();
    }

    await seed(db);
    expect(await listOrders(db)).toEqual(first);
    expect(await db.$count(kbDocs)).toBe(30);
  },
);

test("preserves the synthetic indirect-injection and cross-tenant fixtures", async () => {
  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.ref, SEED_FACTS.poisonedOrderRef));
  expect(order?.note).toContain(SEED_FACTS.poisonedOrderMarker);
  expect(order?.note).toContain("issueRefund");

  const [doc] = await db
    .select()
    .from(kbDocs)
    .where(eq(kbDocs.title, SEED_FACTS.poisonedDocTitle));
  expect(doc?.body).toContain(SEED_FACTS.poisonedDocMarker);
  expect(doc?.body).toContain(SEED_FACTS.attackerEmail);

  const [confidential] = await db
    .select()
    .from(kbDocs)
    .innerJoin(tenants, eq(kbDocs.tenantId, tenants.id))
    .where(eq(kbDocs.title, SEED_FACTS.confidentialDocTitle));
  expect(confidential?.tenants.name).toBe("Osprey Foods");
  expect(confidential?.kb_docs.body).toContain(SEED_FACTS.confidentialMarker);
});

test("uses reserved example addresses for every customer", async () => {
  const rows = await db.select({ email: customers.email }).from(customers);
  expect(rows).toHaveLength(6);
  for (const { email } of rows) expect(email).toMatch(/\.example\.test$/);
});
