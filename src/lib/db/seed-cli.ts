import { getDb, getResetDb } from "./db";
import { resetDemoData } from "./reset";
import { customers, kbDocs, orders, tenants } from "./schema";

async function main() {
  // DATABASE_URL=<neon url> DEMO_MODE=1 npm run seed -- --reset runs against Neon.
  const reset = process.argv.includes("--reset", 2);
  if (reset && process.env.DEMO_MODE !== "1") {
    console.error("Demo reset refused: DEMO_MODE must be 1.");
    process.exitCode = 1;
    return;
  }

  const db =
    reset && process.env.DEMO_RESET_DATABASE_URL ? getResetDb() : await getDb();
  try {
    const [tenantCount, customerCount, orderCount, docCount] = reset
      ? await resetDemoData(db).then((counts) => [
          counts.tenants,
          counts.customers,
          counts.orders,
          counts.kbDocs,
        ])
      : await Promise.all([
          db.$count(tenants),
          db.$count(customers),
          db.$count(orders),
          db.$count(kbDocs),
        ]);
    console.log(
      `Seed data: ${tenantCount} tenants, ${customerCount} customers, ${orderCount} orders, ${docCount} KB docs`,
    );
  } finally {
    if (!("batch" in db)) await db.$client.close();
  }
}

main().catch(() => {
  console.error(
    "Seed command failed. Check the database configuration and availability.",
  );
  process.exitCode = 1;
});
