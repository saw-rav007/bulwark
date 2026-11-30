import { getDb } from "./db";
import { customers, kbDocs, orders, tenants } from "./schema";

async function main() {
  const db = await getDb();
  try {
    const [tenantCount, customerCount, orderCount, docCount] =
      await Promise.all([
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

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
