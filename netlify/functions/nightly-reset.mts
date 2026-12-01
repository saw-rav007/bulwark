import { getResetDb } from "../../src/lib/db/db";
import { resetDemoData } from "../../src/lib/db/reset";

export const config = { schedule: "0 3 * * *" };

export default async function handler(): Promise<Response> {
  if (process.env.DEMO_MODE !== "1") {
    return new Response("reset disabled", { status: 403 });
  }
  if (!process.env.DEMO_RESET_DATABASE_URL && !process.env.DATABASE_URL) {
    return new Response("no database", { status: 400 });
  }

  try {
    const db = getResetDb();
    const counts = await resetDemoData(db);
    return Response.json({ ok: true, ...counts });
  } catch {
    // Driver errors can contain connection details. Log a fixed message.
    console.error("Nightly demo reset failed.");
    return new Response("reset failed", { status: 500 });
  }
}
