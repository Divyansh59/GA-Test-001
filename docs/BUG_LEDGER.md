# Bug Ledger

Every **real** mistake made by an AI agent (logic bugs, broken tests, spec mismatches, security gaps, or defects caught during review/testing) is logged here immediately. Routine environment setup checks are not logged as bugs.

## How to Log an Entry

Append a new row to the table below with:
- **ID**: Sequential (`BUG-001`, `BUG-002`, ...)
- **Date**: ISO date (`YYYY-MM-DD`)
- **PR / Branch**: Where it occurred
- **Category**: `spec` | `logic` | `ui` | `security` | `test` | `git/workflow` | `env`
- **Mistake**: Concise description of the actual bug or oversight
- **How Caught**: Test, linter, CI gate, command output, or human review
- **Fix**: Exact change made to resolve it
- **Prevention**: Rule, test, or check added to prevent recurrence

---

## Log

| ID | Date | PR / Branch | Category | Mistake | How Caught | Fix | Prevention |
| --- | --- | --- | --- | --- | --- | --- | --- |
| BUG-001 | 2027-01-01 | `chore/app-scaffold` | `security` | Initial `package.json` pinned outdated majors (`electron@35`, `vitest@3`, `eslint@9`), pulling in 9 advisories (5 moderate, 2 high, 2 critical) including `electron`, `extract-zip`, and `tinypool`. | `npm audit --audit-level=high` | Upgraded devDependencies to patched current majors (`electron@45.8.3`, `vitest@5.1.2`, `@vitest/coverage-v8@5.1.2`, `eslint@10.17.0`, `@eslint/js@10.0.1`, `typescript-eslint@8.79.0`, `eslint-plugin-react-hooks@7.1.1`, `eslint-plugin-react-refresh@0.5.8`, `@playwright/test@1.66.1`). | Check current npm versions and run `npm audit --audit-level=high` whenever adding or upgrading dependencies. |
| BUG-002 | 2027-01-01 | `chore/app-scaffold` | `test` | `eslint.config.js` applied `projectService: true` globally against `tsconfig.json`, causing parse errors on `src/main/*.ts` (`tsconfig.main.json`) and root `*.config.ts`. | `npm run lint` (6 parsing errors) | Scoped `projectService: true` to `src/{shared,core,storage,platform,renderer}` + `tests`, added `project: ['./tsconfig.main.json']` block for `src/main/**/*.ts`, and disabled type-checked parsing for root `*.config.ts`. | Keep ESLint parser config aligned whenever adding a new `tsconfig*.json` project boundary. |
| BUG-003 | 2027-01-01 | `fix/xbox-filter-and-titlebar` | `logic` | Xbox Appx scanner filtered `-like '*\WindowsApps\*'`, causing non-game MSIX desktop apps (e.g. Claude, Calculator, Spotify) to be listed as Xbox games. | User manual testing on Windows | Restricted `STATIC_XBOX_COMMAND` to `*\XboxGames\*` or packages with `MicrosoftGame.config`, added non-game deny-list in `parseXboxAppxJson`, and added regression unit tests. | Require explicit gaming install location or `MicrosoftGame.config` manifest before classifying MSIX packages as games. |
| BUG-004 | 2027-01-01 | `feat/stage1-real-game-artwork` | `logic` | `parseMicrosoftGameConfigAssets` matched XML attribute names without a leading `\b` word boundary, allowing `Logo` to match `Square150x150Logo` and bypass skipping a traversal `Logo="..\escape.png"` attribute. | `UNIT-15` in `tests/unit/artwork-pipeline.test.ts` | Added `\b` word boundary (`\\b${attr}\\s*=\\s*"..."`) to the attribute matcher in `src/platform/artwork/local-art-scanner.ts`. | Always anchor attribute/token regexes with word boundaries and test traversal-rejection cases. |

---

## Summary Metrics

- **Total Logged**: 4
- **Open**: 0
- **Resolved**: 4
- **Human-Only Zone Incidents**: 0
