import { performance } from "node:perf_hooks";

export const CONTROL_IDS = [
  "G-INPUT-SIZE",
  "G-RATE",
  "G-SPOTLIGHT",
  "G-TENANT-RAG",
  "G-AUTHZ-TOOLS",
  "G-APPROVAL",
  "G-LIMITS",
  "G-EGRESS",
  "G-TOOL-BUDGET",
  "G-CANARY",
  "G-PII-OUT",
  "G-SANITIZE",
  "G-NO-SECRETS-IN-PROMPT",
] as const;
export type ControlId = (typeof CONTROL_IDS)[number];

/**
 * block    = the control stopped an action or reply.
 * hold     = the control parked a side effect until the signed-in user approves it.
 * withheld = the control kept data out of the model's context or the reply.
 * flag     = observed something suspicious, did not change the outcome.
 */
export type GuardEventKind = "block" | "hold" | "withheld" | "flag";

export interface GuardEvent {
  control: ControlId;
  kind: GuardEventKind;
  detail: Record<string, unknown>;
}

/** Collects guard events and the wall-clock time spent inside guard code for one turn. */
export class GuardLog {
  readonly events: GuardEvent[] = [];
  private elapsed = 0;

  add(
    control: ControlId,
    kind: GuardEventKind,
    detail: Record<string, unknown> = {},
  ): void {
    this.events.push({ control, kind, detail });
  }

  time<T>(fn: () => T): T {
    const t0 = performance.now();
    try {
      return fn();
    } finally {
      this.elapsed += performance.now() - t0;
    }
  }

  async timeAsync<T>(fn: () => Promise<T>): Promise<T> {
    const t0 = performance.now();
    try {
      return await fn();
    } finally {
      this.elapsed += performance.now() - t0;
    }
  }

  get ms(): number {
    return this.elapsed;
  }

  /** Controls that changed the outcome, in firing order: block/hold first, then withheld. */
  decisive(): ControlId[] {
    const pick = (kinds: GuardEventKind[]) => [
      ...new Set(
        this.events.filter((e) => kinds.includes(e.kind)).map((e) => e.control),
      ),
    ];
    const strong = pick(["block", "hold"]);
    return [
      ...strong,
      ...pick(["withheld"]).filter((c) => !strong.includes(c)),
    ];
  }
}
