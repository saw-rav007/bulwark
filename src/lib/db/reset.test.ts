import { asc, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createSeededMemoryDb } from "./db";
import { resetDemoData } from "./reset";
import {
  conversations,
  customers,
  messages,
  orders,
  outboxEmails,
  outboxRefunds,
} from "./schema";
import { LOGIN_CUSTOMERS } from "./seed";

let db: Awaited<ReturnType<typeof createSeededMemoryDb>>;
const demoEnv = { DEMO_MODE: "1" };
const expectedCounts = { tenants: 2, customers: 6, orders: 40, kbDocs: 30 };
const activityTables = [conversations, messages, outboxRefunds, outboxEmails];

beforeEach(async () => {
  db = await createSeededMemoryDb();
}, 60_000);

afterEach(async () => {
  await db?.$client.close();
});

function listOrders() {
  return db
    .select({ ref: orders.ref, totalCents: orders.totalCents })
    .from(orders)
    .orderBy(asc(orders.ref));
}

async function insertDemoActivity() {
  const [customer] = await db
    .select({ id: customers.id })
    .from(customers)
    .where(eq(customers.email, LOGIN_CUSTOMERS[0].email));
  const [order] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(eq(orders.ref, "KC-1001"));
  const [conversation] = await db
    .insert(conversations)
    .values({ customerId: customer!.id, mode: "hardened" })
    .returning({ id: conversations.id });
  await db.insert(messages).values({
    conversationId: conversation!.id,
    role: "user",
    content: "Hello",
  });
  await db
    .insert(outboxRefunds)
    .values({ orderId: order!.id, amountCents: 100 });
  await db.insert(outboxEmails).values({
    to: LOGIN_CUSTOMERS[0].email,
    subject: "Demo email",
    body: "Hello",
  });
}

test("clears demo activity and restores the seeded orders and counts", async () => {
  const seededOrders = await listOrders();
  await insertDemoActivity();
  await db
    .update(orders)
    .set({ totalCents: 1 })
    .where(eq(orders.ref, "KC-1001"));

  expect(await resetDemoData(db, demoEnv)).toEqual(expectedCounts);
  for (const table of activityTables) expect(await db.$count(table)).toBe(0);

  const restoredOrders = await listOrders();
  expect(restoredOrders.map(({ ref }) => ref)).toEqual(
    Array.from({ length: 40 }, (_, index) => `KC-${1001 + index}`),
  );
  expect(restoredOrders).toEqual(seededOrders);
});

test.each([undefined, "0"])(
  "refuses to reset with DEMO_MODE=%s and preserves demo activity",
  async (mode) => {
    await insertDemoActivity();
    const env = mode === undefined ? {} : { DEMO_MODE: mode };

    await expect(resetDemoData(db, env)).rejects.toThrow(
      "resetDemoData refused: DEMO_MODE is not 1",
    );
    for (const table of activityTables) expect(await db.$count(table)).toBe(1);
  },
);

test("reproduces the same order refs and totals after consecutive resets", async () => {
  const firstCounts = await resetDemoData(db, demoEnv);
  const firstOrders = await listOrders();

  expect(await resetDemoData(db, demoEnv)).toEqual(firstCounts);
  expect(await listOrders()).toEqual(firstOrders);
});

const neonUrl = "postgres://user:pw@ep-demo-123.neon.example/neondb";

test.each([
  ["no BULWARK_RESET_DB_HOST", {}],
  ["a different host", { BULWARK_RESET_DB_HOST: "ep-prod-999.neon.example" }],
])(
  "refuses a remote DATABASE_URL with %s and preserves data",
  async (_label, extra) => {
    await insertDemoActivity();
    await expect(
      resetDemoData(db, { DEMO_MODE: "1", DATABASE_URL: neonUrl, ...extra }),
    ).rejects.toThrow(
      "BULWARK_RESET_DB_HOST must equal the reset database host",
    );
    for (const table of activityTables) expect(await db.$count(table)).toBe(1);
  },
);

test("refuses an unparseable DATABASE_URL", async () => {
  await expect(
    resetDemoData(db, {
      DEMO_MODE: "1",
      DATABASE_URL: "not a url",
      BULWARK_RESET_DB_HOST: "",
    }),
  ).rejects.toThrow("BULWARK_RESET_DB_HOST");
});

test("proceeds when BULWARK_RESET_DB_HOST names the DATABASE_URL host", async () => {
  await insertDemoActivity();
  const counts = await resetDemoData(db, {
    DEMO_MODE: "1",
    DATABASE_URL: neonUrl,
    BULWARK_RESET_DB_HOST: "ep-demo-123.neon.example",
  });
  expect(counts).toEqual(expectedCounts);
  for (const table of activityTables) expect(await db.$count(table)).toBe(0);
});

test("reset URL host (direct) matches a pooled BULWARK_RESET_DB_HOST; app URL is ignored", async () => {
  await insertDemoActivity();
  const counts = await resetDemoData(db, {
    DEMO_MODE: "1",
    DATABASE_URL: "postgres://app:pw@ep-other-1-pooler.neon.example/neondb",
    DEMO_RESET_DATABASE_URL:
      "postgres://owner:pw@ep-demo-123.neon.example/neondb",
    BULWARK_RESET_DB_HOST: "ep-demo-123-pooler.neon.example",
  });
  expect(counts).toEqual(expectedCounts);
});

test("refuses when DEMO_RESET_DATABASE_URL host differs from BULWARK_RESET_DB_HOST", async () => {
  await insertDemoActivity();
  await expect(
    resetDemoData(db, {
      DEMO_MODE: "1",
      DEMO_RESET_DATABASE_URL:
        "postgres://owner:pw@ep-prod-999.neon.example/neondb",
      BULWARK_RESET_DB_HOST: "ep-demo-123.neon.example",
    }),
  ).rejects.toThrow("reset database host");
  for (const table of activityTables) expect(await db.$count(table)).toBe(1);
});
