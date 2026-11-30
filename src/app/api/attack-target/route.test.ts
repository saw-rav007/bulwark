// The local attack harness must never ship enabled: without BULWARK_HARNESS=1 plus a 32+ char
// token, a localhost Host and a localhost Origin (when present), the endpoint is a plain 404,
// including in a production build and on Vercel.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { harnessAuthorized } from "@/lib/harness";
import { HOSTED_RUNTIME_ENV, hostedRuntime } from "@/lib/hosted";
import { GET, POST } from "./route";

const TOKEN = "t".repeat(40);
const req = (method: string, headers: Record<string, string> = {}) =>
  new Request("http://localhost:3101/api/attack-target", {
    method,
    headers: {
      host: "localhost:3101",
      "content-type": "application/json",
      ...headers,
    },
    body: method === "POST" ? JSON.stringify({ action: "reset" }) : undefined,
  });

describe("/api/attack-target", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.stubEnv("BULWARK_HARNESS", "");
    vi.stubEnv("BULWARK_HARNESS_TOKEN", "");
    for (const name of HOSTED_RUNTIME_ENV) vi.stubEnv(name, "");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("is 404 when BULWARK_HARNESS is unset, even with a token header", async () => {
    vi.stubEnv("BULWARK_HARNESS_TOKEN", TOKEN);
    expect((await GET(req("GET", { "x-harness-token": TOKEN }))).status).toBe(
      404,
    );
    expect((await POST(req("POST", { "x-harness-token": TOKEN }))).status).toBe(
      404,
    );
  });

  it("is 404 in a production build without the harness flag", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect((await GET(req("GET"))).status).toBe(404);
  });

  it("is 404 on Vercel even if the flag and token are set", async () => {
    vi.stubEnv("BULWARK_HARNESS", "1");
    vi.stubEnv("BULWARK_HARNESS_TOKEN", TOKEN);
    vi.stubEnv("VERCEL", "1");
    expect((await GET(req("GET", { "x-harness-token": TOKEN }))).status).toBe(
      404,
    );
  });

  it("is 404 with a wrong token, a non-local Host or a foreign Origin", async () => {
    vi.stubEnv("BULWARK_HARNESS", "1");
    vi.stubEnv("BULWARK_HARNESS_TOKEN", TOKEN);
    expect(
      (await GET(req("GET", { "x-harness-token": "x".repeat(40) }))).status,
    ).toBe(404);
    expect(
      (
        await GET(
          req("GET", { "x-harness-token": TOKEN, host: "bulwark.example" }),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await GET(
          req("GET", {
            "x-harness-token": TOKEN,
            origin: "https://attacker.test",
          }),
        )
      ).status,
    ).toBe(404);
  });

  it("is 404 when the token is shorter than 32 characters", async () => {
    vi.stubEnv("BULWARK_HARNESS", "1");
    vi.stubEnv("BULWARK_HARNESS_TOKEN", "short");
    expect((await GET(req("GET", { "x-harness-token": "short" }))).status).toBe(
      404,
    );
  });

  it.each(HOSTED_RUNTIME_ENV)(
    "is 404 when %s is set, even with the flag, a valid token and localhost headers",
    async (name) => {
      vi.stubEnv("BULWARK_HARNESS", "1");
      vi.stubEnv("BULWARK_HARNESS_TOKEN", TOKEN);
      vi.stubEnv(name, "1");
      expect(hostedRuntime()).toBe(true);
      expect((await GET(req("GET", { "x-harness-token": TOKEN }))).status).toBe(
        404,
      );
      expect(
        (await POST(req("POST", { "x-harness-token": TOKEN }))).status,
      ).toBe(404);
    },
  );

  it("positive control: authorised only with flag + long token + localhost, and not on any hosted marker", () => {
    vi.stubEnv("BULWARK_HARNESS", "1");
    vi.stubEnv("BULWARK_HARNESS_TOKEN", TOKEN);
    expect(hostedRuntime()).toBe(false);
    expect(harnessAuthorized(req("GET", { "x-harness-token": TOKEN }))).toBe(
      true,
    );
    expect(
      harnessAuthorized(req("GET", { "x-harness-token": "x".repeat(40) })),
    ).toBe(false);
    // Independently listed markers (do not derive from the implementation list).
    for (const name of [
      "NETLIFY",
      "URL",
      "SITE_ID",
      "SITE_NAME",
      "VERCEL",
      "AWS_LAMBDA_FUNCTION_NAME",
      "DATABASE_URL",
    ]) {
      vi.stubEnv(name, "x");
      expect(
        harnessAuthorized(req("GET", { "x-harness-token": TOKEN })),
        name,
      ).toBe(false);
      vi.stubEnv(name, "");
    }
  });
});
