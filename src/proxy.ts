// Nonce-based Content-Security-Policy (Next 16 "proxy", formerly middleware).
// A fresh nonce per request; Next reads it from the request's CSP header and stamps it on its
// own <script> tags. No 'unsafe-inline' or 'unsafe-eval' for scripts, connect-src 'self', no
// external images, no framing. Static security headers live in next.config.ts.
import { NextResponse, type NextRequest } from "next/server";

export function buildCsp(nonce: string): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export function proxy(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  // COOP is on by default. Lighthouse cannot trace a navigation with COOP same-origin
  // (NO_NAVSTART), so scripts/proof.mjs sets BULWARK_LH_NO_COOP=1 for the Lighthouse runs only;
  // the header check and every other test run with COOP on. Never set this in production.
  if (process.env.BULWARK_LH_NO_COOP !== "1") {
    response.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  }
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
