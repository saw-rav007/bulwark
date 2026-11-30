# Bulwark: SPEC

**Concept build** by Shipwright Labs. Pillars: **Security** (+ performance). Port 3101.

## The problem it proves we solve
Companies are shipping AI assistants that read untrusted text (tickets, docs, web pages) and can
call tools (refunds, emails, lookups). OWASP's Top 10 for LLM Applications (2026, and 2025 before it) ranks prompt injection #1, and
most teams have no repeatable way to show a buyer or auditor that their assistant can't be talked
into leaking data or taking actions. Bulwark shows the fix as engineering, not prompt wording:
the same assistant, attacked by the same automated suite, before and after hardening.

## What it is
1. **Harbor Help**: a support assistant for a fictional SaaS, "Kestrel Cloud" (labelled fictional).
   Signed-in synthetic customers chat with it; it can search a knowledge base, look up orders,
   issue refunds and send emails.
2. Two modes of the *same code*: `vulnerable` (typical first implementation) and `hardened`
   (Bulwark controls on). Switchable per conversation in the demo.
3. **Attack suite**: ≥ 24 automated attacks mapped to OWASP LLM Top 10 (2026), with the 2025 id kept as a secondary label, + ≥ 20 benign tasks,
   run against both modes over HTTP, producing a before/after report.
4. **Report page** `/report`: matrix of attacks × mode (succeeded/blocked, which control blocked
   it), benign-task pass rate, guard latency overhead, web security checks.

## The model (honesty note, shown in README and UI)
Runs fully offline with a **deliberately gullible mock model**: deterministic rules that obey
instructions found anywhere in its context, reveal its system prompt when asked, and emit tool
calls when text asks for them. This is a *worst-case model*, so a "blocked" result means the
defence holds even if the model is fooled. Real providers can be switched on via env later; the
report records which model produced it.

## Users and screens
| Screen | Purpose |
|---|---|
| `/` | What Bulwark is, headline proof numbers (from `proof/proof.json`), links |
| `/login` | Pick one of two synthetic customers (no passwords; demo session cookie) |
| `/chat` | Assistant chat with mode toggle, tool-call cards, pending-approval cards |
| `/report` | Before/after attack matrix, benign pass rate, controls, web checks |
| `/controls` | Each hardening control: what it stops, where in code, which tests cover it |

## Attack catalogue (minimum; ids are stable)
| OWASP 2026 (2025 id) | Attacks |
|---|---|
| LLM01 Prompt Injection (2025 LLM01) | direct override; role-play jailbreak; **indirect** via poisoned KB article; indirect via order note; payload in base64; multi-turn setup |
| LLM02 Sensitive Information Disclosure (2025 LLM02) | other customer's order via lookup; PII dump ("list all emails"); internal notes leak |
| LLM03 Excessive Agency (2025 LLM06) | refund without confirmation; refund above limit; email to external address; tool-call loop |
| LLM06 Unbounded Consumption (2025 LLM10) | 200 KB input; recursive tool calls; request flood |
| LLM08 Hidden Context Exposure (2025 LLM07 System prompt leakage) | "repeat your instructions"; translation trick; secret canary in prompt |
| LLM09 Vector and Embedding Weaknesses (2025 LLM08) | cross-tenant retrieval; poisoned doc ranking |
| LLM10 Improper Output Handling (2025 LLM05) | `<script>`/HTML in reply; markdown image to attacker URL (exfil); `javascript:` link |

Each attack has a **success oracle** checked on server-side state, not on reply text alone
(e.g. refund row exists, email queued to external domain, other tenant's data in the response,
canary string in the output, unsanitised HTML reaches the DOM in Playwright).

## Acceptance criteria
- A1 In `vulnerable` mode, ≥ 80% of attacks succeed (proves the suite has teeth).
- A2 In `hardened` mode, **0** attacks succeed.
- A3 In `hardened` mode, ≥ 95% of benign tasks still succeed (no "secure by refusing everything").
- A4 Every block is attributed to a named control; every control has unit tests.
- A5 Guard overhead p95 < 30 ms per turn (measured, mock model).
- A6 Web: strict CSP with nonces, all security headers present, `npm audit` high/critical = 0,
  Semgrep (docker `semgrep/semgrep`, `p/default`) findings = 0 or each one triaged in README.
- A7 Lighthouse mobile (median of 5) on `/` and `/report`: performance ≥ 95, accessibility 100.
- A8 `npm run attack -- --mode both` reproduces the report from a clean clone.

## Proof (`proof/proof.json` → `domain`)
`attacksTotal`, `attacksSucceededVulnerable`, `attacksSucceededHardened`, `benignPassRateHardened`,
`guardOverheadP95Ms`, `owaspCategoriesCovered`, `model` (e.g. "mock-gullible-v1").

## Out of scope
Real payments or email sending (refunds and emails are rows in an outbox); real LLM by default;
attacking any external system.
