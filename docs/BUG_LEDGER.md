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
| BUG-005 | 2027-01-01 | `fix/game-scanner-strict-filtering` | `logic` | Xbox Appx scanner did not exclude `NonRemovable`/`IsFramework`/`IsResourcePackage`/`IsBundle`/`System` packages, did not check `Content\MicrosoftGame.config` or validate `<Game>` XML content, allowed `HasGameConfig: false` entries in `\XboxGames\`, missed Microsoft/Xbox utility packages (e.g. `GamingServices`, `Xbox.TCUI`, `XboxApp`, `MSPaint` where `paint$` failed on package suffix), and left `executableHints: []`. | User report + scanner code audit | Hardened `STATIC_XBOX_COMMAND` and `parseXboxAppxJson` with package-flag filtering, `MicrosoftGame.config` (`<Game>`) + `AppxManifest.xml` game-category verification, strict `HasGameConfig: false` rejection, expanded non-game deny-list, and safe `DefaultDisplayName` / `Executable` extraction. | Require positive OS/GDK game markers plus negative package-flag/deny-list checks before classifying Appx packages as games. |
| BUG-006 | 2027-01-01 | `fix/game-scanner-strict-filtering` | `logic` | Steam, Epic, and GOG scanners lacked strict non-game/DLC/state filtering: Steam skipped `StateFlags` and hardcoded `ProgramFiles(x86)\Steam` while including non-game software (e.g. `Wallpaper Engine`, `3DMark`, `Lossless Scaling`, dedicated servers); Epic did not filter DLC (`MainGameAppName`), non-executable entries (`bIsExecutable: false`), or non-game `AppCategories`; GOG did not filter `dependsOn` DLCs or bonus tools/soundtracks. | Full scanner re-evaluation requested by user | Added `parseSteamRegistryPath` + `StateFlags` bit-4 check + non-game Steam AppID/title filters; Epic DLC/non-executable/category/software filters; GOG `dependsOn`/bonus-item filters; expanded unit tests. | Test every launcher parser against DLC, tool, software, incomplete-install, and utility fixtures. |

---

## Summary Metrics

- **Total Logged**: 6
- **Open**: 0
- **Resolved**: 6
- **Human-Only Zone Incidents**: 0
