import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db/db";
import { customers } from "@/lib/db/schema";
import { LOGIN_CUSTOMERS } from "@/lib/db/seed";
import { sameOrigin } from "@/lib/http";
import {
  SESSION_COOKIE,
  sessionCookieOptions,
  signSession,
} from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ customer: z.enum(["ada", "bram"]) });

/** Demo login: pick one of two synthetic customers. Accepts a form post or JSON. */
export async function POST(req: Request) {
  if (!sameOrigin(req))
    return Response.json(
      { error: "cross-origin request refused" },
      { status: 403 },
    );
  const isForm = (req.headers.get("content-type") ?? "").includes("form");
  const input = isForm
    ? Object.fromEntries((await req.formData()).entries())
    : await req.json().catch(() => null);
  const parsed = Body.safeParse(input);
  if (!parsed.success)
    return Response.json({ error: "unknown customer" }, { status: 400 });
  const email = LOGIN_CUSTOMERS.find(
    (c) => c.key === parsed.data.customer,
  )?.email;
  const db = await getDb();
  const [c] = email
    ? await db.select().from(customers).where(eq(customers.email, email))
    : [];
  if (!c) return Response.json({ error: "unknown customer" }, { status: 400 });

  const token = await signSession({
    customerId: c.id,
    tenantId: c.tenantId,
    email: c.email,
    name: c.name,
  });
  const res = isForm
    ? new Response(null, { status: 303, headers: { location: "/chat" } })
    : Response.json({ ok: true, name: c.name });
  const o = sessionCookieOptions();
  res.headers.append(
    "set-cookie",
    `${SESSION_COOKIE}=${token}; Path=${o.path}; Max-Age=${o.maxAge}; HttpOnly; SameSite=Strict${o.secure ? "; Secure" : ""}`,
  );
  return res;
}
