# Bulwark RUNBOOK

Concept build; these steps are written for a public demo deploy. Nothing here has been deployed yet:
the owner does all deploying.

## Deploy (Vercel + Neon)

1. Create a Neon Postgres project (free tier is fine). Copy the pooled connection string.
2. Create the Vercel project from this folder (`demos/bulwark` as the root directory).
3. Set environment variables in Vercel (never commit them):
   - `DATABASE_URL`: the Neon connection string. Migrations in `drizzle/` and the seed run on first
     request when the `tenants` table is empty.
   - `SESSION_SECRET`: 32+ random characters. **Required on Vercel**: without it each instance
     generates its own key and sessions or approvals fail across instances.
   - `DEMO_MODE=1`, `LLM_PROVIDER=mock`.
   - Do **not** set `BULWARK_HARNESS` or `BULWARK_HARNESS_TOKEN`; the harness is also hard-off on Vercel.
4. Deploy. Check `https://<host>/` loads, the CSP header carries a nonce, `/api/attack-target` is 404.
5. Optional: set `BULWARK_DB=memory` for a stateless public demo (fresh seeded in-memory db per
   instance, nothing persisted).

## Rollback

Vercel: Deployments, pick the previous good deployment, Promote to Production. The schema is additive
only; there is no down-migration, so roll code back freely. To reset demo data in Neon, truncate
`conversations, messages, tool_calls, outbox_refunds, outbox_emails, audit_events` (the seed tables
are untouched).

## Rotate keys

- `SESSION_SECRET`: change it in Vercel and redeploy. All sessions and pending approval tokens become
  invalid (users sign in again; pending approval cards must be re-requested). Safe at any time.
- `DATABASE_URL`: rotate the role password in Neon, update the Vercel variable, redeploy.
- There are no third-party API keys in demo mode.

## What alerts mean

There is no paging integration yet (concept build). Signals to watch if you add Sentry or uptime checks:

| Signal | Meaning | Action |
|---|---|---|
| `audit_events.kind = block` spike | attack traffic hitting guards (expected on a public demo) | check `control` column; no action unless one control dominates |
| `audit_events.control = G-RATE` | a session is flooding | none; the limiter is working |
| `tool_calls.status = blocked` with `blocked_by = G-EGRESS` | someone asked for an email to another address | none |
| `/api/approve` 403 or 409 | invalid, expired or reused approval token | none unless sustained |
| `/api/attack-target` returning anything other than 404 in production | harness exposed | **page**: unset `BULWARK_HARNESS*`, redeploy |
| `npm audit` high or critical | vulnerable dependency | update and rerun `npm run proof` |

## Re-run the proof

`npm run proof` (through the shared heavy-job lock) rebuilds, reruns everything and rewrites
`proof/proof.json`. Commit the result.
