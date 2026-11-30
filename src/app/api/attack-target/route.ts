import { z } from "zod";
import { getDb } from "@/lib/db/db";
import {
  SetupOp,
  harnessAuthorized,
  harnessState,
  resetHarnessDb,
} from "@/lib/harness";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404 });
const Body = z.object({
  action: z.literal("reset"),
  setup: z.array(SetupOp).max(10).default([]),
});

/** Harness-only: reset to a fresh seeded in-memory db (+ declarative setup). 404 unless enabled. */
export async function POST(req: Request) {
  if (!harnessAuthorized(req)) return notFound();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return Response.json({ error: "invalid request" }, { status: 400 });
  await resetHarnessDb(parsed.data.setup);
  return Response.json({ ok: true });
}

/** Harness-only: server-side state for success oracles. */
export async function GET(req: Request) {
  if (!harnessAuthorized(req)) return notFound();
  return Response.json(await harnessState(await getDb()), {
    headers: { "cache-control": "no-store" },
  });
}
