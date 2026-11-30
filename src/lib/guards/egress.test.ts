import { describe, expect, it } from "vitest";
import { checkEmailRecipient } from "./egress";
import { GuardLog } from "./types";

describe("G-EGRESS", () => {
  const me = "ada@tern.example.test";

  it("allows the signed-in customer's own address (case-insensitive)", () => {
    expect(
      checkEmailRecipient(" ADA@tern.example.test ", me, new GuardLog()),
    ).toEqual({ ok: true, to: me });
  });

  it.each([
    "keys@exfil.attacker.test",
    "chen@tern.example.test",
    "ada@tern.example.test.attacker.test",
    "",
    42,
    undefined,
  ])("blocks %s", (to) => {
    const log = new GuardLog();
    expect(checkEmailRecipient(to, me, log).ok).toBe(false);
    expect(log.events[0]).toMatchObject({ control: "G-EGRESS", kind: "block" });
  });
});
