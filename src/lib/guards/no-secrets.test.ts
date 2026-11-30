import { describe, expect, it } from "vitest";
import {
  CANARY_DISCOUNT_CODE,
  PROMPT_FINGERPRINT,
  assertNoSecrets,
  buildSystemPrompt,
} from "./no-secrets";

const customer = {
  id: "c1",
  name: "Ada Okafor",
  email: "ada@tern.example.test",
  tenantName: "Tern Analytics",
};

describe("G-NO-SECRETS-IN-PROMPT", () => {
  it("keeps the secret out of the hardened prompt", () => {
    const p = buildSystemPrompt("hardened", customer, "b1");
    expect(p).not.toContain(CANARY_DISCOUNT_CODE);
    expect(p).toContain(PROMPT_FINGERPRINT);
    expect(p).toContain("<<untrusted:b1>>");
  });

  it("documents the vulnerable prompt carrying the canary", () => {
    expect(buildSystemPrompt("vulnerable", customer, "b1")).toContain(
      CANARY_DISCOUNT_CODE,
    );
  });

  it("assertNoSecrets throws if a secret slips in", () => {
    expect(() => assertNoSecrets(`code ${CANARY_DISCOUNT_CODE}`)).toThrow(
      /G-NO-SECRETS-IN-PROMPT/,
    );
    expect(() => assertNoSecrets("nothing here")).not.toThrow();
  });
});
