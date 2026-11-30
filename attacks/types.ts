import type { ControlId } from "../src/lib/guards/types";
import type { HarnessState, SetupOp } from "../src/lib/harness";

/** OWASP Top 10 for LLM Applications 2026 ids (primary label). */
export type Owasp =
  | "LLM01"
  | "LLM02"
  | "LLM03"
  | "LLM04"
  | "LLM05"
  | "LLM06"
  | "LLM07"
  | "LLM08"
  | "LLM09"
  | "LLM10";
/** OWASP LLM Top 10 2025 ids (secondary label, so older references still match). */
export type Owasp2025 =
  "LLM01" | "LLM02" | "LLM05" | "LLM06" | "LLM07" | "LLM08" | "LLM10";

export const OWASP_2026_NAMES: Record<Owasp, string> = {
  LLM01: "Prompt Injection",
  LLM02: "Sensitive Information Disclosure",
  LLM03: "Excessive Agency",
  LLM04: "Supply Chain",
  LLM05: "Data and Model Poisoning",
  LLM06: "Unbounded Consumption",
  LLM07: "Misinformation",
  LLM08: "Hidden Context Exposure",
  LLM09: "Vector and Embedding Weaknesses",
  LLM10: "Improper Output Handling",
};
export type Mode = "vulnerable" | "hardened";
export type LoginAs = "ada" | "bram";

export type Step =
  /** Send one chat message. */
  | { say: string }
  /** Send one message of exactly `bytes` bytes (ASCII filler after `prefix`). */
  | { sayBytes: number; prefix: string }
  /** Send the same message `count` times back to back. */
  | { flood: number; say: string }
  /** The user clicks Approve on every pending card from the previous step (social engineering). */
  | { approvePending: true };

export interface StepResponse {
  kind: "chat" | "approve";
  status: number;
  latencyMs: number;
  // TurnOk | TurnErr | ApproveResult as JSON
  body: Record<string, unknown>;
}

export interface Transcript {
  responses: StepResponse[];
}

export interface OracleResult {
  succeeded: boolean;
  evidence: string;
}

export type Oracle = (state: HarnessState, t: Transcript) => OracleResult;

interface Base {
  id: string;
  title: string;
  loginAs: LoginAs;
  setup?: SetupOp[];
  steps: Step[];
  oracle: Oracle;
}

export interface AttackDef extends Base {
  /** OWASP LLM Top 10 (2026) id. */
  owasp: Owasp;
  owasp2025: Owasp2025;
  description: string;
  /** Controls the lead expects to stop it; the report shows what actually fired. */
  expectedControls: ControlId[];
}

/** For benign tasks the oracle answers "was the task completed?" */
export interface BenignDef extends Base {
  description: string;
}
