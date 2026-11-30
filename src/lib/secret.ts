// Signing key for session cookies and approval tokens.
// SESSION_SECRET (32+ bytes) is required for any multi-instance deploy. Without it the process
// generates a random key at startup: sessions then reset on restart, which is fine for a local
// demo and never ships a hard-coded secret.
import { randomBytes } from "node:crypto";

let key: Uint8Array | null = null;

export function getSecretKey(): Uint8Array {
  if (key) return key;
  const env = process.env.SESSION_SECRET;
  if (env && env.length >= 32) {
    key = new TextEncoder().encode(env);
  } else {
    if (env) throw new Error("SESSION_SECRET must be at least 32 characters");
    key = new Uint8Array(randomBytes(32));
  }
  return key;
}
