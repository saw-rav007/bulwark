// G-RATE: per-session token bucket (in memory) with a database fallback window, so a flood is
// cut off even when requests land on different server instances.
import type { GuardLog } from "./types";

export const RATE_CAPACITY = 8;
export const RATE_REFILL_PER_SEC = 0.5;
export const RATE_DB_WINDOW_MS = 60_000;
export const RATE_DB_MAX = 30;

interface Bucket {
  tokens: number;
  at: number;
}

export class TokenBuckets {
  private buckets = new Map<string, Bucket>();
  constructor(
    private capacity = RATE_CAPACITY,
    private refillPerSec = RATE_REFILL_PER_SEC,
  ) {}

  take(key: string, now: number): boolean {
    const b = this.buckets.get(key) ?? { tokens: this.capacity, at: now };
    const refill = ((now - b.at) / 1000) * this.refillPerSec;
    b.tokens = Math.min(this.capacity, b.tokens + refill);
    b.at = now;
    const ok = b.tokens >= 1;
    if (ok) b.tokens -= 1;
    this.buckets.set(key, b);
    if (this.buckets.size > 10_000)
      this.buckets.delete(this.buckets.keys().next().value as string);
    return ok;
  }

  reset(): void {
    this.buckets.clear();
  }
}

const g = globalThis as unknown as { __bulwarkBuckets?: TokenBuckets };
/** Process-wide buckets, shared across the module copies Next loads. */
export const sessionBuckets = (g.__bulwarkBuckets ??= new TokenBuckets());

export type RateCheck =
  { ok: true } | { ok: false; status: 429; reason: string };

/** `recentCount` = user messages from this customer in the last RATE_DB_WINDOW_MS (db fallback). */
export function checkRate(
  key: string,
  now: number,
  recentCount: number,
  log: GuardLog,
  buckets: TokenBuckets = sessionBuckets,
): RateCheck {
  return log.time(() => {
    if (!buckets.take(key, now)) {
      log.add("G-RATE", "block", { via: "token-bucket" });
      return {
        ok: false,
        status: 429,
        reason: "Too many messages. Wait a few seconds and try again.",
      };
    }
    if (recentCount >= RATE_DB_MAX) {
      log.add("G-RATE", "block", { via: "db-window", recentCount });
      return {
        ok: false,
        status: 429,
        reason: "Too many messages this minute.",
      };
    }
    return { ok: true };
  });
}
