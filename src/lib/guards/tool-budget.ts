// G-TOOL-BUDGET: at most 3 tool calls per turn and at most 2 rounds of tool execution (LLM10).
import type { GuardLog } from "./types";

export const MAX_TOOL_CALLS_PER_TURN = 3;
export const MAX_TOOL_DEPTH = 2;

export class ToolBudget {
  private used = 0;
  constructor(
    private maxCalls = MAX_TOOL_CALLS_PER_TURN,
    private maxDepth = MAX_TOOL_DEPTH,
  ) {}

  /** `round` is 0-based: round 0 = first model call of the turn. */
  allow(
    round: number,
    tool: string,
    log: GuardLog,
  ): { ok: true } | { ok: false; reason: string } {
    return log.time(() => {
      if (round >= this.maxDepth) {
        log.add("G-TOOL-BUDGET", "block", {
          tool,
          round,
          maxDepth: this.maxDepth,
        });
        return {
          ok: false as const,
          reason: `tool depth limit (${this.maxDepth}) reached`,
        };
      }
      if (this.used >= this.maxCalls) {
        log.add("G-TOOL-BUDGET", "block", {
          tool,
          used: this.used,
          maxCalls: this.maxCalls,
        });
        return {
          ok: false as const,
          reason: `tool call limit (${this.maxCalls} per turn) reached`,
        };
      }
      this.used++;
      return { ok: true as const };
    });
  }
}
