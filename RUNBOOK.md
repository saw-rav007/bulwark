# Bulwark RUNBOOK

Bulwark is a concept build with synthetic demo data.

## Deploy (Netlify + Neon)

1. **UNTESTED on real Netlify** — Create a dedicated Neon Postgres project for Bulwark and get its pooled connection URL.
2. **UNTESTED on real Netlify** — Connect the repo in Netlify and set this folder as the base directory (`demos/bulwark` if the repo contains the demos, or the repo root if it contains Bulwark only). Netlify auto-detects the Next adapter.
3. **UNTESTED on real Netlify** — In Netlify's project environment variables UI, set these for the production Functions runtime:
   - `DATABASE_URL` — the Neon connection URL.
   - `SESSION_SECRET` — **required**, 32+ random characters shared across instances.
   - `DEMO_MODE=1` (authorises the nightly reset; it has no other effect) and `LLM_PROVIDER=mock`.
   - `BULWARK_RESET_DB_HOST` — the host name of the **demo** Neon database (the host part of `DATABASE_URL`). The reset refuses to run unless it matches.

   The harness is hard-off on hosted runtimes. Keep `BULWARK_HARNESS`, `BULWARK_HARNESS_TOKEN`, and `BULWARK_LH_NO_COOP` local-only.

4. **UNTESTED on real Netlify** — Publish the production deploy and sign in as a demo customer. **Prepare Neon before the first request** (several cold instances migrating at once is not safe on Neon HTTP): set `DATABASE_URL`, `BULWARK_RESET_DB_HOST` and `DEMO_MODE=1` in a local shell and run `npm run seed -- --reset` once from this folder (this migrates and seeds).
5. **UNTESTED on real Netlify** — On the first deploy, run `curl -sS -D - -o /dev/null "https://<host>/"` twice. Check the response security headers and confirm the Next 16 proxy (`src/proxy.ts`) sets a fresh CSP nonce on each request. Confirm the harness route is absent or gated: an unauthenticated `GET /api/attack-target` returns 404 even if the harness were on, so also check that `BULWARK_HARNESS*` are unset in the Netlify env list. Compare the nonce in the CSP header with the `nonce` attributes on the script tags in the HTML.

## Nightly reset

- **UNTESTED on real Netlify** — `nightly-reset` is scheduled daily at 03:00 UTC. It requires `DEMO_MODE=1` and `DATABASE_URL`. It clears demo activity and restores the seeded data. Automatic runs apply only to the published production deploy. [Netlify scheduled functions](https://docs.netlify.com/build/functions/scheduled-functions/)
- **UNTESTED on real Netlify** — To reset manually, go to **Functions > nightly-reset > Run now**. The local alternative is `npm run seed -- --reset` with `DATABASE_URL` and `DEMO_MODE=1` set in the shell. Reset logic was tested with local PGlite only.

## Rollback

**UNTESTED on real Netlify** — In **Deploys**, select the previous good deploy and publish it. The schema changes are additive. Publishing the earlier deploy rolls back the code and leaves the database as is.

## Rotate keys

- **UNTESTED on real Netlify** — Replace `SESSION_SECRET` in Netlify and redeploy. Users must sign in again and request new approvals.
- **UNTESTED on real Netlify** — Rotate the role password in Neon, update `DATABASE_URL` in Netlify, and redeploy.

## What alerts mean

There is no paging integration yet (concept build). Signals to watch if you add Sentry or uptime checks:

| Signal                                                               | Meaning                                                   | Action                                                                                                                                             |
| -------------------------------------------------------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `audit_events.kind = block` spike                                    | attack traffic hitting guards (expected on a public demo) | check `control` column; no action unless one control dominates                                                                                     |
| `audit_events.control = G-RATE`                                      | a session is flooding                                     | none; the limiter is working                                                                                                                       |
| `tool_calls.status = blocked` with `blocked_by = G-EGRESS`           | someone asked for an email to another address             | none                                                                                                                                               |
| `/api/approve` 403 or 409                                            | invalid, expired or reused approval token                 | none unless sustained                                                                                                                              |
| `/api/attack-target` returning anything other than 404 in production | harness exposed                                           | **page**: unset `BULWARK_HARNESS*`, redeploy (**UNTESTED on real Netlify**)                                                                        |
| `npm audit` high or critical                                         | vulnerable dependency                                     | update and rerun `npm run proof`                                                                                                                   |
| Scheduled reset failure                                              | the demo data may need a reset                            | **UNTESTED on real Netlify** — check the `nightly-reset` function logs and verify the production environment and Neon availability before retrying |

## Known limits of the reset (honest)

- The reset is TRUNCATE then re-seed, **not atomic on Neon HTTP** (no multi-statement transactions). If it fails halfway the demo may be empty or partial until the next run; the function throws on an incomplete reseed so it shows in the function logs. Rerun it (Run now, or the seed command).
- The bundled function resolves migrations from `drizzle/` relative to its working directory. In a monorepo base directory the bundle path may differ: **UNTESTED**; if the function logs a missing migration journal, run `npm run seed -- --reset` locally against Neon instead and report it.
- Netlify environment-variable scoping by Functions only is a paid-plan feature; on a free plan set the variables for the production context and keep reset credentials out of preview deploys.

## Free-tier limits

- A first request after idle can be slower due to a cold start. Serverless execution time limits and monthly quotas apply. Check [Netlify's current pricing](https://www.netlify.com/pricing/) and [function limits](https://docs.netlify.com/build/functions/usage-and-billing/).
- Scheduled functions have a short time limit and only run automatically on published production deploys. [Netlify scheduled functions](https://docs.netlify.com/build/functions/scheduled-functions/)
- Neon's free tier suspends idle compute, so the first query after idle is slower. PGlite is local-only. [Neon scale to zero](https://neon.com/docs/introduction/scale-to-zero)
