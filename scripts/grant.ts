// Least-privilege grants for the restricted runtime role. Run once with the OWNER connection:
//   DATABASE_URL=<owner url> npm run db:grant     (role name: BULWARK_APP_ROLE, default bulwark_app)
// The runtime role gets DML on the app tables and sequences only: no DDL, no TRUNCATE.
import { neon } from "@neondatabase/serverless";

const role = process.env.BULWARK_APP_ROLE || "bulwark_app";
if (!/^[a-z_][a-z0-9_]*$/.test(role) || !process.env.DATABASE_URL) {
  console.error(
    "db:grant needs DATABASE_URL (owner) and a simple BULWARK_APP_ROLE name.",
  );
  process.exit(1);
}
const sql = neon(process.env.DATABASE_URL);
const statements = [
  `GRANT USAGE ON SCHEMA public TO ${role}`,
  `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${role}`,
  `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${role}`,
];
async function main() {
  try {
    for (const statement of statements) await sql.query(statement);
    console.log(`Granted least-privilege DML to ${role}.`);
  } catch {
    console.error(
      "db:grant failed. Check the owner connection and that tables exist (run npm run seed first).",
    );
    process.exit(1);
  }
}

void main();
