import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import { drizzle as drizzlePGlite } from "drizzle-orm/pglite";
import { migrateDb } from "./migrate";
import { schema } from "./schema";
import { seed } from "./seed";

export type Db =
  | ReturnType<typeof drizzleNeon<typeof schema>>
  | ReturnType<typeof drizzlePGlite<typeof schema>>;

// One database per server process, shared by every module copy Next loads (see secret.ts).
const g = globalThis as unknown as { __bulwarkDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  if (!g.__bulwarkDb) {
    const initializing = initializeDb().catch((error: unknown) => {
      if (g.__bulwarkDb === initializing) g.__bulwarkDb = undefined;
      throw error;
    });
    g.__bulwarkDb = initializing;
  }
  return g.__bulwarkDb;
}

// Owner-role connection used only by the nightly reset (TRUNCATE needs ownership). No migration.
export function getResetDb(): Db {
  const url = process.env.DEMO_RESET_DATABASE_URL || process.env.DATABASE_URL;
  if (!url) throw new Error("no reset database configured");
  return drizzleNeon(neon(url), { schema });
}

export function setDb(db: Db): void {
  g.__bulwarkDb = Promise.resolve(db);
}

async function initializeDb(): Promise<Db> {
  const { DATABASE_URL, PGLITE_DIR } = process.env;

  if (DATABASE_URL) {
    const db = drizzleNeon(neon(DATABASE_URL), { schema });
    // The restricted runtime role cannot create tables: migrations run with the owner role in the
    // provisioning setup (`npm run seed`), and BULWARK_SKIP_MIGRATE=1 skips them at runtime.
    if (process.env.BULWARK_SKIP_MIGRATE !== "1") await migrateDb(db);
    await seed(db);
    return db;
  }

  // BULWARK_DB=memory: a fresh seeded in-memory database per server process (harness, e2e,
  // proof, and a public demo where nothing should persist).
  if (process.env.BULWARK_DB === "memory") {
    return initializePGlite(new PGlite(), true);
  }

  const dataDir = PGLITE_DIR || ".data/pglite";
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- The directory comes from server configuration.
  mkdirSync(dirname(dataDir), { recursive: true });
  return initializePGlite(new PGlite(dataDir), true);
}

async function initializePGlite(client: PGlite, seeded: boolean) {
  const db = drizzlePGlite(client, { schema });
  try {
    await migrateDb(db);
    if (seeded) await seed(db);
    return db;
  } catch (error) {
    await client.close();
    throw error;
  }
}

export function createMemoryDb() {
  return initializePGlite(new PGlite(), false);
}

export function createSeededMemoryDb() {
  return initializePGlite(new PGlite(), true);
}
