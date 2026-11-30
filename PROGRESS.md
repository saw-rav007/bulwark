# Bulwark progress

- 2026-11-30 slices 1-6 committed (scaffold, schema+seed, mock-gullible, tools, pipeline+routes, guards+tests).
- 2026-11-30 slice 5 UI committed; slice 7 committed (24 attacks with OWASP 2026 ids, written by lead after Codex declined; 22 benign by Codex; runner, oracles, in-process check: vuln 24/24, hardened 0/24, benign 22/22). Next: slice 9 (CSP proxy + e2e, lead), then slices 8 and 10 to Codex after its window resets.
- 2026-11-30 slice 9 committed: nonce CSP (src/proxy.ts), headers, dynamic rendering, 12 e2e incl. XSS oracles + axe pass; HTTP attack run: vuln 24/24, hardened 0/24, benign 22/22, guard p95 11 ms. Next: slices 8 + 10 via Codex, then full DoD run + docs.
- slices 8+10 committed. Next: full DoD (npm ci, lint, typecheck, test, e2e, proof) then README/RUNBOOK/CASE_STUDY.
- 2026-11-30 proof generated and valid (commit 9dd7d86). Blocker: Semgrep not run (Docker Desktop off); rerun npm run proof with Docker up.
- Blockers: none else.
