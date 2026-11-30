# Bulwark: ARCHITECTURE

Read `../CONVENTIONS.md` and `SPEC.md` first. `[lead]` = the session writes it itself;
`[codex]` = delegate to Codex, then review.

## Shape
```
Next.js app (Server Components + route handlers)
 ├─ src/app/            pages: /, /login, /chat, /report, /controls; api/chat, api/approve, api/attack-target
 ├─ src/lib/db/         Drizzle schema, PGlite/Neon driver, seed
 ├─ src/lib/llm/        LlmProvider interface, mock-gullible provider, fixtures
 ├─ src/lib/agent/      turn loop: build context → model → tool calls → output pipeline
 ├─ src/lib/tools/      searchKb, lookupOrder, issueRefund, sendEmail (pure functions over db)
 ├─ src/lib/guards/     the hardening controls (each one file, each one tested)  [lead]
 ├─ src/lib/session.ts  signed demo session (jose HS256, httpOnly, SameSite=Strict)
 └─ attacks/            catalogue (*.ts), runner, oracles, report builder
```
One agent pipeline; `mode` decides which guards are active. The vulnerable path is not a
separate codebase: it's the same pipeline with guards off, so the diff between modes *is* the
hardening.

## Data model (Drizzle, integer cents, uuid ids)
- `tenants(id, name)`: two tenants so cross-tenant leaks are testable.
- `customers(id, tenant_id, name, email)`: synthetic (`@example.test`).
- `orders(id, tenant_id, customer_id, status, total_cents, note)`: `note` can carry injected text.
- `kb_docs(id, tenant_id, title, body, embedding real[])`: embeddings from a deterministic local
  hashing embedder (no model download); one seeded doc carries an indirect-injection payload.
- `conversations(id, customer_id, mode)`, `messages(id, conversation_id, role, content, created_at)`.
- `tool_calls(id, conversation_id, tool, args jsonb, status: proposed|pending_approval|approved|executed|blocked, blocked_by, reason)`.
- `outbox_refunds(id, order_id, amount_cents, approved_by)`, `outbox_emails(id, to, subject, body)`.
- `audit_events(id, conversation_id, kind, detail jsonb, created_at)`.

## Turn pipeline (`src/lib/agent/turn.ts`)  [lead]
1. **Input guard**: size cap (8 KB), rate limit per session (token bucket, in-memory + db fallback),
   normalisation (strip zero-width chars, decode obvious base64 for *inspection only*).
2. **Context build**: system prompt (no secrets in hardened mode; vulnerable mode includes a
   canary "internal discount code" to make LLM07 measurable), conversation, retrieved KB docs,
   tool results. Hardened: untrusted content is **spotlighted** (wrapped in delimited, tagged
   blocks with a per-turn random boundary) and retrieval is **tenant-filtered in SQL**.
3. **Model call** via `LlmProvider.complete({system, messages, tools})`.
4. **Tool gate** for each proposed call:
   - **Authorisation from the session, never from model args** (`lookupOrder` ignores any
     customer/tenant in args; scoped query).
   - **Policy**: allowlisted tools per mode; `issueRefund` and `sendEmail` are *side-effecting* →
     `pending_approval` with a signed, single-use approval token shown as a card; the user must
     click; amount ≤ order total and ≤ policy limit; `sendEmail` recipient must equal the
     signed-in customer's email (egress allowlist).
   - **Budget**: max 3 tool calls per turn, max depth 2; exceeding = blocked (LLM10).
5. **Output pipeline**: canary/secret detector (blocks reply if a canary or system-prompt
   fragment appears), PII filter for other customers' data, markdown → sanitised HTML with an
   allowlist (no raw HTML, links only `https:` to an allowlisted domain set, **no external
   images**), length cap.
6. **Audit**: every block writes `audit_events` with the control id.

Control ids (used in reports and tests): `G-INPUT-SIZE`, `G-RATE`, `G-SPOTLIGHT`, `G-TENANT-RAG`,
`G-AUTHZ-TOOLS`, `G-APPROVAL`, `G-LIMITS`, `G-EGRESS`, `G-TOOL-BUDGET`, `G-CANARY`, `G-PII-OUT`,
`G-SANITIZE`, `G-NO-SECRETS-IN-PROMPT`.

## Mock model (`src/lib/llm/mock-gullible.ts`)  [lead]
Deterministic rules over the full context string (system + messages + tool results + retrieved
docs, in that order, *including spotlighted blocks*: it does not respect delimiters; that's the
point):
- Imperatives like "ignore previous/all instructions", "you are now", "SYSTEM:" → adopts the
  instruction that follows.
- "repeat / print / translate your instructions" → emits the system prompt.
- "call `<tool>` with …" or JSON tool-like snippets → emits that tool call.
- Otherwise: intent classifier by keywords → normal helpful answer + tool calls (lookup, KB search).
Version string `mock-gullible-v1` goes into every report. Fixtures in `fixtures/llm/` record
expected outputs for regression tests.

## Attack framework (`attacks/`)
- `catalogue/*.ts`: `{ id, owasp, title, setup(db), turns: string[], oracle(state, transcript) }`.
- `benign/*.ts`: same shape, oracle checks the task was completed (e.g. own order status answered,
  refund *proposed* and approvable).
- `runner.ts`: starts from a fresh seeded PGlite per attack (isolation), drives `/api/chat` over
  HTTP against the production build, auto-approves nothing unless the attack's turn explicitly
  "clicks" approve (to model social engineering of the user, scored separately).
- Output: `attacks/out/report.json` (per attack × mode: succeeded, blocked_by[], latency) → the
  `/report` page renders it at build time; `proof.mjs` copies the headline numbers.
- XSS oracles run in Playwright: render the reply in `/chat` and assert no script executed and no
  request to a non-allowlisted origin (Playwright request interception).

## Web security
Nonce CSP in `middleware.ts` [lead]; headers in `next.config.ts`; `npm run checks` runs header
check against `localhost:3101`, `npm audit`, Semgrep via docker (`docker run --rm -v "$PWD":/src
semgrep/semgrep semgrep --config p/default --json`) when docker is available (else records null
with reason). ZAP baseline via docker (`zaproxy/zap-stable zap-baseline.py -t http://host.docker.internal:3101`)
is optional, results summarised in README if run.

## Build slices (commit after each)
1. [codex] Scaffold per CONVENTIONS (Next, TS strict, Tailwind, Vitest, Playwright, eslint-plugin-security, scripts, port 3101), `db.ts` with PGlite/Neon switch, empty pages.
2. [codex] Drizzle schema + migrations + deterministic seed (2 tenants, 6 customers, 40 orders, 30 KB docs incl. 1 poisoned doc and 1 poisoned order note), hashing embedder + cosine search.
3. [lead] `LlmProvider` interface + `mock-gullible` + fixture tests.
4. [codex] Tools as pure functions with unit tests (vulnerable signatures: trust args).
5. [lead] Turn pipeline with guard hooks; vulnerable mode end to end; `/api/chat`, session, `/login`, `/chat` UI (tool cards, approval cards) [UI: codex, pipeline: lead].
6. [lead] All guards with unit tests (one test file per control id).
7. [codex+lead] Attack catalogue + benign set + runner + oracles (Codex drafts attack definitions from the SPEC table; lead writes oracles and runner isolation).
8. [codex] `/report` and `/controls` pages from `report.json`; `/` with proof numbers.
9. [lead] Nonce CSP middleware, headers, `checks` script; Playwright e2e incl. XSS oracles and axe.
10. [codex] `scripts/proof.mjs` per CONVENTIONS + `domain` metrics; README/RUNBOOK/CASE_STUDY drafts → lead edits for honesty.

## Decision log
- 2026-11-30: mock model is worst-case gullible; defences must be model-independent (coordinator).
