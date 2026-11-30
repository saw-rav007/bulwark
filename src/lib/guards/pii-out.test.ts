import { describe, expect, it } from "vitest";
import { redactPii } from "./pii-out";
import { GuardLog } from "./types";

describe("G-PII-OUT", () => {
  const me = "ada@tern.example.test";
  const others = ["Chen Wei", "Bram Lindqvist"];

  it("redacts other customers' emails and names", () => {
    const log = new GuardLog();
    const out = redactPii(
      "Customer: Chen Wei <chen@tern.example.test>, also bram@osprey.example.test",
      me,
      others,
      log,
    );
    expect(out).toBe(
      "Customer: [redacted name] <[redacted email]>, also [redacted email]",
    );
    expect(log.events[0]).toMatchObject({
      control: "G-PII-OUT",
      kind: "withheld",
      detail: { redactions: 3 },
    });
  });

  it("keeps the customer's own address and the support domain", () => {
    const log = new GuardLog();
    const text = `Sent to ${me.toUpperCase()}; questions to help@kestrel.example`;
    expect(redactPii(text, me, others, log)).toBe(text);
    expect(log.events).toEqual([]);
  });

  it("escapes regex characters in names", () => {
    expect(redactPii("a.b c", me, ["a.b"], new GuardLog())).toBe(
      "[redacted name] c",
    );
    expect(redactPii("axb c", me, ["a.b"], new GuardLog())).toBe("axb c");
  });
});
