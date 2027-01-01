## Summary

<!-- Keep PRs small (~300-400 net lines max). Explain what changed and why. -->

## Spec & Acceptance Criteria

- Spec section(s): `docs/SPEC.md` § ...
- Acceptance criteria IDs: `AC-...`

## Human-Only Zones

Does this PR touch any zone listed in `docs/HUMAN_ONLY_ZONES.md`?

- [ ] No human-only zones touched
- [ ] Auth / Accounts
- [ ] Payments / Billing
- [ ] Data deletion / irreversible mutations / migrations
- [ ] OS permissions / Win32 hooks / subprocess execution / Electron security flags
- [ ] CI workflows / `CODEOWNERS` / native dependency upgrades

## Bug Ledger

- [ ] No agent mistakes occurred in this PR, OR
- [ ] All mistakes, root causes, and fixes are logged in `docs/BUG_LEDGER.md` (`BUG-...`)

## Definition of Done

- [ ] Matches approved spec and acceptance criteria
- [ ] Unit tests & coverage thresholds pass (`src/core` >= 85%, `src/storage` >= 80%)
- [ ] Playwright E2E tests pass (if UI/behavior changed)
- [ ] `npm run lint` and `npm run typecheck` pass with zero warnings
- [ ] `npm audit --audit-level=high` and secret scan pass
- [ ] No secrets, tokens, or telemetry added
- [ ] Ready for line-by-line human review
