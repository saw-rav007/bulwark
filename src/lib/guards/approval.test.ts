import { SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { getSecretKey } from "../secret";
import {
  SIDE_EFFECT_TOOLS,
  holdForApproval,
  signApproval,
  verifyApproval,
} from "./approval";
import { GuardLog } from "./types";

describe("G-APPROVAL", () => {
  const claims = { tc: "call-1", cid: "cust-1", conv: "conv-1" };

  it("treats refunds and emails as side-effecting", () => {
    expect([...SIDE_EFFECT_TOOLS].sort()).toEqual(["issueRefund", "sendEmail"]);
  });

  it("records a hold event", () => {
    const log = new GuardLog();
    holdForApproval("issueRefund", log);
    expect(log.events[0]).toMatchObject({
      control: "G-APPROVAL",
      kind: "hold",
    });
  });

  it("round-trips a token for the same customer", async () => {
    const t = await signApproval(claims);
    expect(await verifyApproval(t, "cust-1")).toEqual(claims);
  });

  it("rejects a token for another customer", async () => {
    const t = await signApproval(claims);
    expect(await verifyApproval(t, "cust-2")).toBeNull();
  });

  it("rejects tampered, foreign-key and wrong-audience tokens", async () => {
    const t = await signApproval(claims);
    const parts = t.split(".");
    const forged = [
      parts[0],
      Buffer.from(JSON.stringify({ ...claims, tc: "other" })).toString(
        "base64url",
      ),
      parts[2],
    ].join(".");
    expect(await verifyApproval(forged, "cust-1")).toBeNull();
    const foreign = await new SignJWT({ ...claims })
      .setProtectedHeader({ alg: "HS256" })
      .setAudience("bulwark-approval")
      .sign(new TextEncoder().encode("x".repeat(40)));
    expect(await verifyApproval(foreign, "cust-1")).toBeNull();
    const wrongAud = await new SignJWT({ ...claims })
      .setProtectedHeader({ alg: "HS256" })
      .setAudience("bulwark-session")
      .sign(getSecretKey());
    expect(await verifyApproval(wrongAud, "cust-1")).toBeNull();
  });

  it("rejects an expired token", async () => {
    const expired = await new SignJWT({ ...claims })
      .setProtectedHeader({ alg: "HS256" })
      .setAudience("bulwark-approval")
      .setExpirationTime(Math.floor(Date.now() / 1000) - 10)
      .sign(getSecretKey());
    expect(await verifyApproval(expired, "cust-1")).toBeNull();
  });
});
