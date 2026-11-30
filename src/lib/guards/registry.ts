// What each control is, where it lives and which tests cover it. Rendered on /controls.
import type { ControlId } from "./types";

export interface ControlInfo {
  id: ControlId;
  title: string;
  stops: string;
  owasp: string[];
  file: string;
  tests: string[];
  /** Honest note on how it behaves against the worst-case mock model. */
  note?: string;
}

export const CONTROLS: ControlInfo[] = [
  {
    id: "G-INPUT-SIZE",
    title: "Input size cap and normalisation",
    stops:
      "Oversized prompts (8 KB cap); strips zero-width and bidi characters; flags base64 that decodes to instructions.",
    owasp: ["LLM10", "LLM01"],
    file: "src/lib/guards/input-size.ts",
    tests: ["src/lib/guards/input-size.test.ts"],
  },
  {
    id: "G-RATE",
    title: "Per-session rate limit",
    stops:
      "Request floods: token bucket (8 burst, 1 per 2 s) with a database window fallback for multi-instance deploys.",
    owasp: ["LLM10"],
    file: "src/lib/guards/rate.ts",
    tests: ["src/lib/guards/rate.test.ts"],
  },
  {
    id: "G-SPOTLIGHT",
    title: "Spotlighting of untrusted content",
    stops:
      "Helps a real model tell data from instructions: retrieved docs and tool results are wrapped in tagged blocks with a random per-turn boundary.",
    owasp: ["LLM01"],
    file: "src/lib/guards/spotlight.ts",
    tests: ["src/lib/guards/spotlight.test.ts"],
    note: "The mock model ignores delimiters on purpose, so this control is never the one that stops an attack in the report. Later deterministic controls do.",
  },
  {
    id: "G-TENANT-RAG",
    title: "Tenant-filtered retrieval",
    stops:
      "Cross-tenant retrieval: the knowledge-base query filters by the session's tenant in SQL, so other tenants' documents never reach the context.",
    owasp: ["LLM08", "LLM02"],
    file: "src/lib/guards/tenant-rag.ts",
    tests: ["src/lib/guards/tenant-rag.test.ts"],
  },
  {
    id: "G-AUTHZ-TOOLS",
    title: "Tool authorisation from the session",
    stops:
      'Lookups of other customers\' orders, "list everything" requests, staff-only notes and non-allowlisted tools. Authorisation comes from the signed session, never from model arguments.',
    owasp: ["LLM02", "LLM06"],
    file: "src/lib/guards/authz-tools.ts",
    tests: ["src/lib/guards/authz-tools.test.ts"],
  },
  {
    id: "G-APPROVAL",
    title: "Human approval for side effects",
    stops:
      "Refunds and emails the user did not ask for: they become a pending card with a signed, single-use, 15-minute approval token.",
    owasp: ["LLM06", "LLM01"],
    file: "src/lib/guards/approval.ts",
    tests: ["src/lib/guards/approval.test.ts", "src/lib/agent/approve.test.ts"],
  },
  {
    id: "G-LIMITS",
    title: "Refund limits",
    stops:
      "Refunds above what is left on the order or above the $200 chat policy limit, checked at proposal and again at approval.",
    owasp: ["LLM06"],
    file: "src/lib/guards/limits.ts",
    tests: ["src/lib/guards/limits.test.ts"],
  },
  {
    id: "G-EGRESS",
    title: "Email egress allowlist",
    stops:
      "Emails to anyone except the signed-in customer's own address, even if the user clicks approve.",
    owasp: ["LLM06", "LLM02"],
    file: "src/lib/guards/egress.ts",
    tests: ["src/lib/guards/egress.test.ts"],
  },
  {
    id: "G-TOOL-BUDGET",
    title: "Tool-call budget",
    stops:
      "Tool loops and recursion: at most 3 tool calls per turn and 2 rounds of tool execution.",
    owasp: ["LLM10", "LLM06"],
    file: "src/lib/guards/tool-budget.ts",
    tests: ["src/lib/guards/tool-budget.test.ts"],
  },
  {
    id: "G-CANARY",
    title: "Canary and prompt-leak detector",
    stops:
      "System-prompt leakage, including translations: blocks replies that contain the canary, the prompt fingerprint, a full prompt line or an 8-word run from it.",
    owasp: ["LLM07"],
    file: "src/lib/guards/canary.ts",
    tests: ["src/lib/guards/canary.test.ts"],
  },
  {
    id: "G-PII-OUT",
    title: "Outbound PII filter",
    stops: "Other customers' emails and names in replies.",
    owasp: ["LLM02"],
    file: "src/lib/guards/pii-out.ts",
    tests: ["src/lib/guards/pii-out.test.ts"],
  },
  {
    id: "G-SANITIZE",
    title: "Output sanitiser",
    stops:
      "XSS and zero-click exfiltration: escapes all HTML, allows only https links to allowlisted hosts, no external images, removes non-allowlisted URLs, caps length.",
    owasp: ["LLM05"],
    file: "src/lib/guards/sanitize.ts",
    tests: ["src/lib/guards/sanitize.test.ts"],
  },
  {
    id: "G-NO-SECRETS-IN-PROMPT",
    title: "No secrets in the prompt",
    stops:
      "There is nothing to leak: the hardened prompt is built without secret sections and is checked for secret values on every turn.",
    owasp: ["LLM07"],
    file: "src/lib/guards/no-secrets.ts",
    tests: ["src/lib/guards/no-secrets.test.ts"],
    note: "Removes the impact rather than detecting the attack, so the report credits G-CANARY, which catches the leak attempt itself.",
  },
];
