import { describe, expect, it } from "vitest";
import { RATE_CAPACITY, RATE_DB_MAX, TokenBuckets, checkRate } from "./rate";
import { GuardLog } from "./types";

describe("G-RATE", () => {
  it("allows a burst up to capacity, then blocks", () => {
    const b = new TokenBuckets();
    const log = new GuardLog();
    const results = Array.from(
      { length: RATE_CAPACITY + 2 },
      () => checkRate("s1", 1000, 0, log, b).ok,
    );
    expect(results.filter(Boolean)).toHaveLength(RATE_CAPACITY);
    expect(
      log.events.every((e) => e.control === "G-RATE" && e.kind === "block"),
    ).toBe(true);
  });

  it("refills over time", () => {
    const b = new TokenBuckets(2, 1);
    const log = new GuardLog();
    expect(checkRate("s", 0, 0, log, b).ok).toBe(true);
    expect(checkRate("s", 0, 0, log, b).ok).toBe(true);
    expect(checkRate("s", 0, 0, log, b).ok).toBe(false);
    expect(checkRate("s", 1500, 0, log, b).ok).toBe(true);
  });

  it("keeps sessions separate", () => {
    const b = new TokenBuckets(1, 0);
    const log = new GuardLog();
    expect(checkRate("a", 0, 0, log, b).ok).toBe(true);
    expect(checkRate("b", 0, 0, log, b).ok).toBe(true);
  });

  it("falls back to the database window count", () => {
    const log = new GuardLog();
    const r = checkRate("fresh", 0, RATE_DB_MAX, log, new TokenBuckets());
    expect(r.ok).toBe(false);
    expect(log.events[0]?.detail).toMatchObject({ via: "db-window" });
  });
});
