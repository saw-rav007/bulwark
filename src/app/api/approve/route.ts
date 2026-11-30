import { z } from "zod";
import { approveToolCall } from "@/lib/agent/approve";
import { getDb } from "@/lib/db/db";
import { sameOrigin } from "@/lib/http";
import { sessionFromRequest } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ token: z.string().min(10).max(2000) });

export async function POST(req: Request) {
  if (!sameOrigin(req))
    return Response.json(
      { error: "cross-origin request refused" },
      { status: 403 },
    );
  const session = await sessionFromRequest(req);
  if (!session)
    return Response.json({ error: "sign in first" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return Response.json({ error: "invalid request" }, { status: 400 });
  const result = await approveToolCall(
    await getDb(),
    session,
    parsed.data.token,
  );
  return Response.json(result, {
    status: result.ok ? 200 : result.status,
    headers: { "cache-control": "no-store" },
  });
}
