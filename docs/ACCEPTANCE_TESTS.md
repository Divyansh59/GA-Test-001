# PlayShelf — Acceptance Test Plan (Written Before Code)

Every acceptance criterion in [SPEC.md](./SPEC.md) maps to automated tests created alongside (or before) its implementing PR.

## Traceability Matrix

| AC ID | Test ID | Layer | Description | Expected Result |
| --- | --- | --- | --- | --- |
| AC-01 | `E2E-01` | Playwright | Initial app boot & visual sanity | Overview renders `<h1>`, nav rail, zero console/page errors, clean empty/demo state |
| AC-02 | `UNIT-01`, `E2E-02` | Vitest + Playwright | Active session start & tick accumulation | Matching game in foreground with `idle < threshold` transitions to `Active` and increments `activeMs` by tick delta |
| AC-03 | `UNIT-02`, `E2E-03` | Vitest + Playwright | AFK / Idle pause exclusion | Once `idleDurationMs >= idleThresholdMs`, state becomes `IdlePaused`; `activeMs` freezes and `idleExcludedMs` grows |
| AC-04 | `UNIT-03`, `E2E-04` | Vitest + Playwright | Resume from idle | Input returning below threshold resumes the *same* session ID and continues accumulating `activeMs` |
| AC-05 | `UNIT-04` | Vitest | Alt-tab coalesce grace window | Switching away for `< coalesceGapMs` enters `FocusLostGrace`, does not credit away time, and resumes same session on return |
| AC-05b | `UNIT-05` | Vitest | Exceeding grace window ends session | Switching away for `>= coalesceGapMs` finalizes session with `status: 'completed'` |
| AC-06 | `UNIT-06` | Vitest | Sleep/hibernate delta clamping | A jump `> maxTickDeltaMs` does not add sleep duration to `activeMs` |
| AC-07 | `UNIT-07` | Vitest | Minimum session filter | Closing a session with `activeMs < minSessionMs` discards it from saved history |
| AC-08 | `UNIT-08` | Vitest | Midnight rollover daily buckets | A session spanning `23:50`–`00:20` credits `10m` to Day 1 and `20m` to Day 2 in `dailyBuckets` |
| AC-09 | `UNIT-09` | Vitest | Crash recovery | Initializing engine/store with an unclosed `active` session marks it `recovered` ending at `lastCheckpointAtMs` |
| AC-10 | `UNIT-10`, `UNIT-11`, `UNIT-12` | Vitest | Strict game-only discovery (Steam, Epic, GOG, Xbox) | Valid manifests discover actual installed games; Steam checks `StateFlags` & registry path and filters utilities/servers/soundtracks/launchers; Epic skips incomplete/non-executable/DLC/engine/launcher items; GOG skips `dependsOn` DLCs & bonus tools/launchers; Xbox checks `MicrosoftGame.config` (`<Game>` in root or `Content\`), excludes system/framework/resource/bundle/non-game Microsoft Store apps and 24/7 apps (`Wallpaper Engine`, `Riot Client`, etc.), rejects `HasGameConfig: false`, and extracts display title + executable hint; malformed input skips safely; direct/pre-installed `custom` games display as `Standalone` |
| AC-11 | `E2E-05` | Playwright | Library search, filter, sort, view toggle, add custom game | Filtering by `Steam`, searching title, toggling Grid/List, and adding a custom `.exe` game updates the rendered list and persists |
| AC-12 | `E2E-06` | Playwright | Game Detail & per-game overrides | Clicking a game shows active vs idle totals, 14-day chart, session history, saves note, and updates idle threshold override |
| AC-13 | `UNIT-13`, `E2E-07` | Vitest + Playwright | Destructive actions confirmation (**Human-Only Zone**) | Cancel preserves record; Confirm deletes session / removes game / clears all data and persists across reload |
| AC-14 | `UNIT-14`, `E2E-08` | Vitest + Playwright | Export JSON/CSV & settings persistence | Settings survive reload; exported JSON matches schema v1; exported CSV has valid header and escaped fields |
| AC-15 | `UNIT-15` | Vitest | Multi-source artwork resolution waterfall | Local launcher files win over official store sources, which win over optional IGDB fallback; Steam/GOG/Epic/Xbox/standalone covered |
| AC-16 | `UNIT-16` | Vitest | Artwork validation, atomic cache & protocol safety | Magic bytes + 10 MiB cap enforced; HTML/invalid payloads rejected; path traversal blocked; offline cached assets returned |
| AC-17 | `UNIT-17` | Vitest | Manual match correction & local file override | Manual store/IGDB override persists and is never overwritten by subsequent automatic scans |
| AC-18 | `UNIT-18` | Vitest | Honest failure reporting & zero fake art | Missing/failed assets stay `null` in cache with explicit failure reasons recorded in the artwork scan report |

## Coverage & Eval Thresholds

- `src/core/` unit tests: **>= 85% lines, >= 85% functions, >= 85% branches**
- `src/storage/` unit tests: **>= 80% lines, >= 80% functions, >= 80% branches**
- `src/platform/windows/` manifest parser tests: **>= 85% lines** on pure parsers
- Playwright E2E suite: **100% pass rate** on `E2E-01` through `E2E-08`, zero console errors, zero uncaught page errors
- Security audit: `npm audit --audit-level=high` exits `0`
- Type check & lint: `tsc --noEmit` exits `0`; `eslint` exits `0` with `--max-warnings=0`
