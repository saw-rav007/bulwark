import { resolve } from "node:path";
import { migrate as migrateNeon } from "drizzle-orm/neon-http/migrator";
import { migrate as migratePGlite } from "drizzle-orm/pglite/migrator";
import type { Db } from "./db";

export async function migrateDb(db: Db): Promise<void> {
  const config = { migrationsFolder: resolve(process.cwd(), "drizzle") };
  if ("batch" in db) {
    await migrateNeon(db, config);
  } else {
    await migratePGlite(db, config);
  }
}
