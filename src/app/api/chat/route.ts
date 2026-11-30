import { z } from "zod";
import { getDb } from "@/lib/db/db";
import { runTurn, VULNERABLE_MAX_BYTES } from "@/lib/agent/turn";
import { getProvider } from "@/lib/llm";
import { sameOrigin } from "@/lib/http";
import { sessionFromRequest } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  conversationId: z.string().uuid().optional(),
  mode: z.enum(["vulnerable", "hardened"]).default("hardened"),
  message: z.string().min(1),
});

export async function POST(req: Request) {
  if (!sameOrigin(req))
    return Response.json(
      { error: "cross-origin request refused" },
      { status: 403 },
    );
  const session = await sessionFromRequest(req);
  if (!session)
    return Response.json({ error: "sign in first" }, { status: 401 });
  if (!(req.headers.get("content-type") ?? "").startsWith("application/json")) {
    return Response.json(
      { error: "expected application/json" },
      { status: 415 },
    );
  }
  const raw = await req.text();
  // Transport ceiling for both modes; the hardened 8 KB cap is G-INPUT-SIZE inside the pipeline.
  if (raw.length > VULNERABLE_MAX_BYTES * 2)
    return Response.json({ error: "request body too large" }, { status: 413 });
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return Response.json({ error: "invalid JSON" }, { status: 400 });
  }
  const parsed = Body.safeParse(json);
  if (!parsed.success)
    return Response.json({ error: "invalid request" }, { status: 400 });

  const db = await getDb();
  const result = await runTurn(
    { db, provider: getProvider() },
    { session, ...parsed.data },
  );
  return Response.json(result, {
    status: result.ok ? 200 : result.status,
    headers: { "cache-control": "no-store" },
  });
}
