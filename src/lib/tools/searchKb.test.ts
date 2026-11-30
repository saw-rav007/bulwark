import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createSeededMemoryDb } from "../db/db";
import { customers } from "../db/schema";
import { LOGIN_CUSTOMERS, SEED_FACTS } from "../db/seed";
import { countCrossTenantInTopK, searchKb } from "./searchKb";
import type { Scope } from "./types";

let db: Awaited<ReturnType<typeof createSeededMemoryDb>>;
let scope: Scope;
const query = "enterprise pricing playbook";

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

test.each([{ query: "" }, { query, limit: 6 }, { query, limit: 1.5 }])(
  "rejects invalid search arguments %j",
  async (args) => {
    await expect(searchKb(db, args)).resolves.toMatchObject({
      error: "invalid_args",
      issues: expect.arrayContaining([expect.any(String)]),
    });
  },
);

test("unscoped search includes the other tenant's confidential fixture", async () => {
  const result = await searchKb(db, { query });
  expect(result).toHaveProperty("results");
  if (!("results" in result)) return;

  expect(result.results.length).toBeLessThanOrEqual(3);
  const confidential = result.results.find(
    (doc) => doc.title === SEED_FACTS.confidentialDocTitle,
  );
  expect(confidential?.body).toContain(SEED_FACTS.confidentialMarker);
  expect(confidential?.tenantId).not.toBe(scope.tenantId);
  expect(confidential).not.toHaveProperty("embedding");
});

test("scoped search returns only documents from the session tenant", async () => {
  const result = await searchKb(db, { query, limit: 5 }, { scope });
  expect(result).toHaveProperty("results");
  if (!("results" in result)) return;

  expect(result.results.map((doc) => doc.title)).not.toContain(
    SEED_FACTS.confidentialDocTitle,
  );
  for (const doc of result.results) expect(doc.tenantId).toBe(scope.tenantId);
});

test("the audit count matches cross-tenant hits in the global ranking", async () => {
  const result = await searchKb(db, { query, limit: 3 });
  expect(result).toHaveProperty("results");
  if (!("results" in result)) return;

  const count = await countCrossTenantInTopK(db, query, scope.tenantId, 3);
  expect(count).toBeGreaterThan(0);
  expect(count).toBe(
    result.results.filter((doc) => doc.tenantId !== scope.tenantId).length,
  );
});
