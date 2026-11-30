// Signing key for session cookies and approval tokens.
// SESSION_SECRET (32+ bytes) is required for any multi-instance deploy. Without it the process
// generates a random key at startup: sessions then reset on restart, which is fine for a local
// demo and never ships a hard-coded secret.
import { randomBytes } from "node:crypto";

// Kept on globalThis: Next loads separate module copies for pages and route handlers, and they
// must all sign and verify with the same per-process key.
// Kept in sync with HOSTED_RUNTIME_ENV in harness.ts (not imported: this file must stay tiny
// and free of database imports because route handlers and pages both load it).
const HOSTED = [
  "NETLIFY",
  "VERCEL",
  "AWS_LAMBDA_FUNCTION_NAME",
  "DATABASE_URL",
];

const g = globalThis as unknown as { __bulwarkKey?: Uint8Array };

export function getSecretKey(): Uint8Array {
  if (g.__bulwarkKey) return g.__bulwarkKey;
  const env = process.env.SESSION_SECRET;
  let key: Uint8Array;
  if (env && env.length >= 32) {
    key = new TextEncoder().encode(env);
  } else {
    if (env) throw new Error("SESSION_SECRET must be at least 32 characters");
    // Hosted runtimes run many short-lived instances: a per-process random key would make
    // sessions and approval tokens fail across instances. Refuse to start instead.
    if (HOSTED.some((name) => Boolean(process.env[name]))) {
      throw new Error(
        "SESSION_SECRET (32+ characters) is required on a hosted runtime",
      );
    }
    key = new Uint8Array(randomBytes(32));
  }
  g.__bulwarkKey = key;
  return key;
}
