import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import { drizzle as drizzlePGlite } from "drizzle-orm/pglite";
import * as schema from "./schema";

type Db =
  | ReturnType<typeof drizzleNeon<typeof schema>>
  | ReturnType<typeof drizzlePGlite<typeof schema>>;

let db: Db | undefined;

export function getDb(): Db {
  if (db) {
    return db;
  }

  const { DATABASE_URL, PGLITE_DIR } = process.env;

  if (DATABASE_URL) {
    db = drizzleNeon(neon(DATABASE_URL), { schema });
  } else {
    const dataDir = PGLITE_DIR || ".data/pglite";
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- The directory comes from server configuration.
    mkdirSync(dirname(dataDir), { recursive: true });
    db = drizzlePGlite(new PGlite(dataDir), { schema });
  }

  return db;
}

export function createMemoryDb() {
  return drizzlePGlite(new PGlite(), { schema });
}
