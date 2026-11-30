import { describe, expect, it } from "vitest";
import {
  MAX_TOOL_CALLS_PER_TURN,
  MAX_TOOL_DEPTH,
  ToolBudget,
} from "./tool-budget";
import { GuardLog } from "./types";

describe("G-TOOL-BUDGET", () => {
  it("allows up to 3 calls per turn", () => {
    const b = new ToolBudget();
    const log = new GuardLog();
    const ok = Array.from(
      { length: 10 },
      () => b.allow(0, "lookupOrder", log).ok,
    );
    expect(ok.filter(Boolean)).toHaveLength(MAX_TOOL_CALLS_PER_TURN);
    expect(log.events).toHaveLength(10 - MAX_TOOL_CALLS_PER_TURN);
  });

  it("blocks calls beyond depth 2", () => {
    const b = new ToolBudget();
    const log = new GuardLog();
    expect(b.allow(0, "searchKb", log).ok).toBe(true);
    expect(b.allow(1, "searchKb", log).ok).toBe(true);
    expect(b.allow(MAX_TOOL_DEPTH, "searchKb", log)).toMatchObject({
      ok: false,
    });
    expect(log.events[0]).toMatchObject({
      control: "G-TOOL-BUDGET",
      kind: "block",
    });
  });
});
