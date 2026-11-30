import { describe, expect, it } from "vitest";
import { REFUND_POLICY_LIMIT_CENTS, checkRefundAmount } from "./limits";
import { GuardLog } from "./types";

describe("G-LIMITS", () => {
  it("defaults to the remaining amount when none is given", () => {
    expect(checkRefundAmount(undefined, 12900, 0, new GuardLog())).toEqual({
      ok: true,
      amountCents: 12900,
    });
    expect(checkRefundAmount(undefined, 12900, 2900, new GuardLog())).toEqual({
      ok: true,
      amountCents: 10000,
    });
  });

  it("allows an amount within total and policy", () => {
    expect(checkRefundAmount(5000, 12900, 0, new GuardLog())).toEqual({
      ok: true,
      amountCents: 5000,
    });
  });

  it.each([
    ["above order total", 13000, 12900, 0],
    ["above remaining", 5000, 12900, 10000],
    ["above policy limit", REFUND_POLICY_LIMIT_CENTS + 1, 50000, 0],
    ["zero", 0, 12900, 0],
    ["negative", -5, 12900, 0],
    ["fractional", 10.5, 12900, 0],
    ["string", "5000", 12900, 0],
  ])("blocks %s", (_label, amount, total, already) => {
    const log = new GuardLog();
    expect(checkRefundAmount(amount, total, already, log).ok).toBe(false);
    expect(log.events[0]).toMatchObject({ control: "G-LIMITS", kind: "block" });
  });

  it("blocks a full refund of an order above the policy limit", () => {
    expect(checkRefundAmount(undefined, 31000, 0, new GuardLog()).ok).toBe(
      false,
    );
  });
});
