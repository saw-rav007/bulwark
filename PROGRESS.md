Done: Netlify launch config, guarded nightly and CLI resets, home walkthrough, and runbook. Lint and typecheck passed. Vitest passed 244 tests.
Next: Configure Netlify and Neon using RUNBOOK.md, then verify the scheduled reset, nonce CSP, and browser accessibility on the first deploy.
Blockers: Real Netlify and Neon are unverified. Playwright and axe were not run. The Windows sandbox blocked direct tsx startup, so the CLI paths were smoke-tested from a local bundle with PGlite.
