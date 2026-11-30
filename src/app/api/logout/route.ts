import { sameOrigin } from "@/lib/http";
import { SESSION_COOKIE } from "@/lib/session";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!sameOrigin(req))
    return Response.json(
      { error: "cross-origin request refused" },
      { status: 403 },
    );
  const res = new Response(null, {
    status: 303,
    headers: { location: "/login" },
  });
  res.headers.append(
    "set-cookie",
    `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict`,
  );
  return res;
}
