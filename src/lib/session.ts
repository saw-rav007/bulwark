// Signed demo session: jose HS256 JWT in an httpOnly, SameSite=Strict cookie. No passwords: the
// login page lets you pick one of two synthetic customers.
import { SignJWT, jwtVerify } from "jose";
import { getSecretKey } from "./secret";

export const SESSION_COOKIE = "bw_session";
const AUD = "bulwark-session";
export const SESSION_TTL_SECONDS = 8 * 60 * 60;

export interface Session {
  customerId: string;
  tenantId: string;
  email: string;
  name: string;
}

export async function signSession(s: Session): Promise<string> {
  return new SignJWT({ ...s })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(AUD)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(getSecretKey());
}

export async function verifySession(
  token: string | undefined,
): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSecretKey(), {
      audience: AUD,
      algorithms: ["HS256"],
    });
    const { customerId, tenantId, email, name } = payload as Partial<Session>;
    if (
      typeof customerId !== "string" ||
      typeof tenantId !== "string" ||
      typeof email !== "string" ||
      typeof name !== "string"
    ) {
      return null;
    }
    return { customerId, tenantId, email, name };
  } catch {
    return null;
  }
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "strict" as const,
    secure:
      process.env.NODE_ENV === "production" &&
      process.env.BULWARK_INSECURE_COOKIE !== "1",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  };
}

/** Reads the session from a Request's Cookie header (route handlers). */
export async function sessionFromRequest(
  req: Request,
): Promise<Session | null> {
  const cookie = req.headers.get("cookie") ?? "";
  const m = new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`).exec(cookie);
  return verifySession(m?.[1]);
}
