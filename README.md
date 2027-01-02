<p>
  <img src="build/icon.svg" alt="PlayShelf logo" width="64" height="64" />
</p>

# PlayShelf

Minimalistic, local-first, scalable **Windows active-playtime tracker** built with Electron, React 19, TypeScript, Vite, and Vanilla CSS.

PlayShelf automatically discovers installed games across **Steam**, **Epic Games**, **GOG Galaxy**, **Xbox / Microsoft Store**, and custom executables, and counts playtime **only while a game is in focus and actively played** (excluding AFK/idle periods, brief alt-tabs, and system sleep).

---

## Features (v1.0)

- **Active vs. Idle Tracking Engine (`src/core/`)** — Pure deterministic TypeScript state machine (`stopped`, `active`, `idle-paused`, `focus-lost-grace`, `manual-paused`) with alt-tab coalescing, sleep delta clamping, minimum session filter, local-midnight bucketing, and crash recovery.
- **Zero-Keylogger Privacy** — Windows idle detection uses `GetLastInputInfo()` tick-count delta only (no keystrokes, mouse coordinates, clipboard, or screenshots). 100% offline, zero telemetry, `$0` API cost.
- **Automatic Library Discovery (`src/platform/windows/`)** — Pure manifest parsers and read-only scanners for Steam (`libraryfolders.vdf` / `appmanifest_*.acf`), Epic (`.item`), GOG (registry), Xbox (`Get-AppxPackage`), plus manual custom `.exe` entries.
- **Persistent Low-Overhead Win32 Worker** — Single hidden PowerShell C# P/Invoke worker compiled once (static constant, zero string interpolation, no admin privileges required).
- **Minimalistic Obsidian UI (`src/renderer/`)** — Four calm views (`Overview`, `Library`, `Game Detail & Sessions`, `Settings`) with tabular timers, CSP-safe pure SVG charts, `Ctrl+K` quick search, and `ConfirmDangerDialog` guarding every destructive action.
- **Scalable Architecture** — Core `EventBus`, `PluginRegistry` (`src/core/plugins/`), `RendererModuleRegistry` (`src/renderer/modules/`), backend-agnostic `PlayShelfStore` repository (`JsonFileStore` now, drop-in `SqliteStore` ready), and `DemoTrackerAdapter` for non-Windows dev & CI.

---

## Project Structure

```text
src/
├── shared/       # Domain types & allow-listed IPC contracts
├── core/         # Pure TS tracking engine, matcher, buckets, EventBus, PluginRegistry
├── storage/      # PlayShelfStore interface, atomic JSON store, migrations, JSON/CSV exporters
├── platform/     # Windows scanners & Win32 worker + deterministic Demo adapter
├── main/         # Hardened Electron main process, sandboxed preload, validated IPC
└── renderer/     # React 19 UI, CSS design tokens, ModuleRegistry, views, components
tests/
├── unit/         # Vitest suites with enforced V8 coverage thresholds
└── e2e/          # Playwright E2E acceptance tests (E2E-01 through E2E-08)
docs/             # SPEC, ACCEPTANCE_TESTS, BUG_LEDGER, HUMAN_ONLY_ZONES, SAFETY
AGENTS.md         # Engineering conventions & Definition of Done
```

---

## Quick Start (Local Development)

Requires **Node.js 22+**.

```bash
npm install
```

### 1. Run UI in Browser (Demo Mode — Windows, macOS, Linux)
```bash
npm run dev
```
Open `http://127.0.0.1:5173`. Demo Mode includes a seeded 14-day library and deterministic simulator controls (`Simulate Hades II`, `Simulate idle`, `End session`, plus Settings simulator controls).

### 2. Run Desktop App Locally (Electron)
```bash
npm run build
npx electron .
```
- On **Windows**, PlayShelf automatically scans installed games and tracks foreground active playtime live via Win32.
- On **Linux / macOS**, PlayShelf runs in Demo Mode using the exact same Electron IPC boundary and local `JsonFileStore`.

### 3. Build Windows Installer (`.exe` / NSIS)
Run **Actions → Build Windows Installer → Run workflow** on GitHub (or push a `v*` tag). It builds and uploads the `playshelf-windows-nsis` artifact (`release/*.exe`) from a `windows-latest` runner.

---

## Verification & CI Gates

```bash
npm audit --audit-level=high   # Dependency security audit
npm run lint                   # ESLint (flat config, zero warnings)
npm run typecheck              # Strict tsc --noEmit (renderer + main)
npm run test:unit              # Vitest + V8 coverage thresholds
npm run build                  # Vite renderer + Electron CommonJS main
npm run test:e2e               # Playwright E2E (E2E-01 through E2E-08)
```

Coverage thresholds enforced in `vitest.config.ts`:
- `src/core/`: `>= 85%` lines, functions, branches, statements
- `src/storage/`: `>= 80%` lines, functions, branches, statements
- `src/platform/windows/*-parser.ts`: `>= 85%` lines, functions, statements; `>= 80%` branches

---

## Engineering Workflow & Governance

This repository follows the 7-step workflow defined in [AGENTS.md](./AGENTS.md):
1. Spec first — [docs/SPEC.md](./docs/SPEC.md) & [docs/ACCEPTANCE_TESTS.md](./docs/ACCEPTANCE_TESTS.md)
2. Conventions — [AGENTS.md](./AGENTS.md)
3. Small PRs targeting `main`
4. CI gates — `.github/workflows/ci.yml`
5. Human-Only Zones — [docs/HUMAN_ONLY_ZONES.md](./docs/HUMAN_ONLY_ZONES.md) & `.github/CODEOWNERS`
6. Bug Ledger — [docs/BUG_LEDGER.md](./docs/BUG_LEDGER.md)
7. Safety Basics — [docs/SAFETY.md](./docs/SAFETY.md)
