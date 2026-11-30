import { sql } from "drizzle-orm";
import type { Db } from "./db";
import { customers, kbDocs, orders, tenants } from "./schema";
import { seed } from "./seed";

export async function resetDemoData(
  db: Db,
  env: Record<string, string | undefined> = process.env,
): Promise<{
  tenants: number;
  customers: number;
  orders: number;
  kbDocs: number;
}> {
  if (env.DEMO_MODE !== "1") {
    throw new Error("resetDemoData refused: DEMO_MODE is not 1");
  }
  // Wrong-database guard: with a remote DATABASE_URL the operator must also name the host of the
  // DEMO database in BULWARK_RESET_DB_HOST. Pasting a production URL by mistake then fails here
  // instead of wiping it. (PGlite, with no DATABASE_URL, is always local demo data.)
  if (env.DATABASE_URL) {
    let host = "";
    try {
      host = new URL(env.DATABASE_URL).hostname;
    } catch {
      /* unparseable URL: refuse below */
    }
    if (!host || env.BULWARK_RESET_DB_HOST !== host) {
      throw new Error(
        "resetDemoData refused: BULWARK_RESET_DB_HOST must equal the DATABASE_URL host",
      );
    }
  }

  await db.execute(sql`
    TRUNCATE public.audit_events, public.outbox_emails, public.outbox_refunds, public.tool_calls, public.messages,
      public.conversations, public.kb_docs, public.orders, public.customers, public.tenants RESTART IDENTITY
  `);
  await seed(db);

  const [tenantCount, customerCount, orderCount, docCount] = await Promise.all([
    db.$count(tenants),
    db.$count(customers),
    db.$count(orders),
    db.$count(kbDocs),
  ]);
  // Not atomic on Neon HTTP (no multi-statement transactions): verify the reseed completed so a
  // partial failure surfaces as an error (the nightly function logs it) instead of a quiet empty demo.
  if (
    tenantCount !== 2 ||
    customerCount !== 6 ||
    orderCount !== 40 ||
    docCount !== 30
  ) {
    throw new Error("resetDemoData: reseed incomplete, rerun the reset");
  }
  return {
    tenants: tenantCount,
    customers: customerCount,
    orders: orderCount,
    kbDocs: docCount,
  };
}
