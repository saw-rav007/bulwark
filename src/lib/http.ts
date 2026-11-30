// CSRF defence for state-changing routes (on top of SameSite=Strict cookies): browsers send an
// Origin header on cross-site POSTs; refuse any Origin that does not match the request host.
// Requests without Origin (curl, the attack harness over HTTP) are allowed: they carry no
// ambient browser cookies unless the caller set them explicitly.
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.get("host");
  } catch {
    return false;
  }
}
