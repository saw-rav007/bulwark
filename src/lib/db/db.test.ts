import { sql } from "drizzle-orm";
import { expect, test } from "vitest";
import { createMemoryDb } from "./db";

test(
  "runs a query in the in-memory database",
  { timeout: 15_000 },
  async () => {
    const db = createMemoryDb();

    try {
      const result = await db.execute<{ value: number }>(
        sql`select 1 as value`,
      );
      expect(result.rows).toEqual([{ value: 1 }]);
    } finally {
      await db.$client.close();
    }
  },
);
