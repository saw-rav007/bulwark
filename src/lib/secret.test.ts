import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// secret.ts caches its key on globalThis; clear it so each case starts fresh.
const clear = () => {
  delete (globalThis as { __bulwarkKey?: unknown }).__bulwarkKey;
};

describe("getSecretKey", () => {
  beforeEach(async () => {
    clear();
    vi.unstubAllEnvs();
    for (const n of [
      "NETLIFY",
      "VERCEL",
      "AWS_LAMBDA_FUNCTION_NAME",
      "DATABASE_URL",
    ])
      vi.stubEnv(n, "");
    vi.stubEnv("SESSION_SECRET", "");
  });
  afterEach(() => {
    clear();
    vi.unstubAllEnvs();
  });

  it("uses SESSION_SECRET when it is long enough", async () => {
    vi.stubEnv("SESSION_SECRET", "s".repeat(40));
    const { getSecretKey } = await import("./secret");
    expect(new TextDecoder().decode(getSecretKey())).toBe("s".repeat(40));
  });

  it("rejects a short SESSION_SECRET", async () => {
    vi.stubEnv("SESSION_SECRET", "short");
    const { getSecretKey } = await import("./secret");
    expect(() => getSecretKey()).toThrow(/32 characters/);
  });

  it("generates a random per-process key locally when unset", async () => {
    const { getSecretKey } = await import("./secret");
    expect(getSecretKey()).toHaveLength(32);
  });

  it.each(["NETLIFY", "VERCEL", "AWS_LAMBDA_FUNCTION_NAME", "DATABASE_URL"])(
    "refuses to start without SESSION_SECRET when %s is set",
    async (name) => {
      vi.stubEnv(name, "1");
      const { getSecretKey } = await import("./secret");
      expect(() => getSecretKey()).toThrow(/required on a hosted runtime/);
    },
  );
});
