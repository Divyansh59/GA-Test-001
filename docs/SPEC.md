# PlayShelf — Product & Technical Specification (v1.0)

> **Status**: Draft for Human Review (PR #1 — Spec First)  
> **Target Platform**: Windows 10/11 (primary), with Linux/macOS Demo Adapter for development & CI  
> **Architecture**: Electron + React 19 + TypeScript + Vite + Vanilla CSS  

---

## 1. Purpose & Product Vision

**PlayShelf** is a minimalistic, local-first Windows desktop application that automatically discovers installed games and tracks **active playtime** — counting time only while the game window is in focus and the player is actively interacting (excluding AFK/idle periods and background launchers).

It is intentionally architected with clean module, storage, and platform adapter boundaries so future interactive features (playtime goals, session notes, streaks, achievements, tags/collections, rich stats, optional cloud sync, or community cards) can be added as isolated plugins/PRs without refactoring the core.

### Non-Goals for v1
- No user accounts, login, payments, or cloud servers.
- No keylogging, screenshot capture, game memory reading, or injection overlays.
- No external API keys or internet connection required to function.
- No admin/elevated privileges required.

---

## 2. Core User Flows & UI/UX Architecture

### Aesthetic & Design System (PlayShelf v2 — Approved Redesign)
- **Tone**: Premium, cinematic dark gaming dashboard with Windows 11 Fluent Design influences, bento grid layout, and an 8-point spacing system.
- **Palette (WCAG AA verified)**:
  - Canvas: charcoal (`#0B0D12`), Surface: (`#151922`), Elevated: (`#1D2330`), hairline border (`rgba(255, 255, 255, 0.08)`).
  - Text: Primary (`#F4F6FA`, `16.26:1`), secondary (`#A7B0C2`, `8.07:1`), muted (`#8490A6`, `5.46:1`).
  - Accents: Violet (`#7C5CFF` borders/bars/icons, `#6A48F5` button fill `5.44:1` with white, `#9B84FF` link text `5.98:1`), mint (`#34D399`, `9.15:1`) for live tracking, amber (`#F59E0B`, `8.19:1`) for paused/idle.
- **Typography (offline-bundled via `@fontsource/*`)**:
  - Headings: `Space Grotesk`.
  - Body / UI: `Inter`.
  - Timers / stats: `JetBrains Mono` with `font-variant-numeric: tabular-nums`.
- **Imagery & Chrome**: Custom frameless PlayShelf title bar (replaces default Electron menu bar), custom app icon (`build/icon.png` + `build/icon.ico`), `lucide-react` icons, platform badges (`Steam`, `Xbox`, `Epic`, `GOG`, `Custom`), game cover art with seeded fallbacks, blurred hero backdrop on Now Playing, skeleton loaders, unclipped 7-day chart labels with friendly empty state, visible `:focus-visible` states.
- **Layout**: Frameless title bar + slim left navigation rail (`Overview`, `Library`, `Sessions`, `Settings`) + responsive bento grid canvas (`900×600` up to wide monitors).

### Views (v1)

1. **Overview (`overview`)**
   - **Now Playing Spotlight**: Shows currently active game, live ticking active session timer, idle-paused indicator when AFK, total active time today, and a manual Pause/Resume Tracking button. When idle with no game running, shows a calm empty state with "Scan Library" and quick-resume suggestions.
   - **Summary Strip**: Active Today, Active This Week, Sessions Today, Games Tracked.
   - **7-Day Active Playtime Chart**: Minimal horizontal/vertical SVG bar chart with hover tooltips showing exact `Xh Ym`.
   - **Recently Played List**: Compact rows with title, source badge (`Steam`, `Epic`, `GOG`, `Xbox`, `Custom`), last played relative time, and total active time.

2. **Library (`library`)**
   - Search bar, source filter chips (`All`, `Steam`, `Epic`, `GOG`, `Xbox`, `Custom`), sort selector (`Most Played`, `Recently Played`, `Title A–Z`), and view toggle (`Grid` / `List`).
   - Manual **"Add Custom Game"** modal (display name, executable path, optional category tag).
   - **"Rescan Installed Games"** button triggering the discovery adapter.
   - Clicking any game opens the **Game Detail & Sessions** panel/view.

3. **Game Detail & Sessions (`sessions` / `/games/:id`)**
   - Hero stats: Total Active Time, Total Idle Excluded, Session Count, Longest Session, Last Played.
   - 14-day playtime bar chart for that game.
   - Per-game tracking override: custom idle timeout threshold (inherit global or override 1–30 min), ignore/exclude from tracking toggle, and optional user notes.
   - Chronological session log (`Date`, `Start`, `End`, `Active Duration`, `Idle Excluded`, `Status`).
   - **Delete Session / Remove Game** action behind an explicit confirmation dialog (**Human-Only Zone**).

4. **Settings (`settings`)**
   - **Tracking**: Idle timeout threshold (default `5 min`, range `1–30 min`), polling interval (default `2 s`, range `1–10 s`), minimum session duration to persist (default `15 s`), coalesce gap for quick alt-tabs (default `60 s`).
   - **System**: Launch on Windows startup (stubbed/disabled outside Windows), minimize to system tray on close.
   - **Data & Privacy**: Export full library & sessions as JSON or CSV, **Clear All Playtime Data** confirmation flow (**Human-Only Zone**).
   - **Environment**: Shows active adapter mode (`Windows Live Tracker` vs `Simulated Demo Mode`). In Demo Mode, provides deterministic simulation controls (`Start`, `Go Idle`, `Resume`, `Stop`) so users, CI, and Playwright can test live tracking deterministically.

---

## 3. Active Playtime Tracking Engine (`src/core/`)

The tracking engine is a **pure, deterministic TypeScript state machine** with zero OS, Electron, or React dependencies. It consumes periodic `TrackerSnapshot` ticks and emits domain events + persisted sessions.

### Inputs (`TrackerSnapshot`)
```ts
export interface TrackerSnapshot {
  timestampMs: number;          // Monotonic-adjusted wall clock UTC ms
  foregroundExePath: string | null; // Normalized executable path of active window
  foregroundProcessName: string | null;
  foregroundWindowTitle: string | null;
  idleDurationMs: number;       // System time since last keyboard/mouse input
  isTrackingPaused: boolean;    // Manual user pause toggle
}
```

### State Machine

```mermaid
stateDiagram-v2
    [*] --> Stopped
    Stopped --> Active: Matched game in foreground && !idle && !paused
    Active --> IdlePaused: Same game in foreground && idle >= threshold
    Active --> FocusLostGrace: Different/no game in foreground
    Active --> ManualPaused: User clicks Pause
    IdlePaused --> Active: Same game && idle < threshold && !paused
    IdlePaused --> FocusLostGrace: Game loses foreground
    IdlePaused --> ManualPaused: User clicks Pause
    FocusLostGrace --> Active: Same game regains foreground within coalesceGapMs && !idle
    FocusLostGrace --> IdlePaused: Same game regains foreground within coalesceGapMs && idle >= threshold
    FocusLostGrace --> Stopped: Grace window expires OR different game enters foreground
    ManualPaused --> Active: User resumes && matched game in foreground && !idle
    ManualPaused --> Stopped: User resumes && no game OR game exits
```

### Core Rules
1. **Active Time Accounting**: Only ticks spent transitioning within/from `Active` add to `activeMs`. Time spent in `IdlePaused`, `FocusLostGrace`, or `ManualPaused` does **not** inflate `activeMs`.
2. **Idle Exclusion Accounting**: While the matched game remains in foreground (or inside `IdlePaused`), time above the idle threshold is tracked separately as `idleExcludedMs`.
3. **Tick Delta Clamping**: If the PC sleeps or hibernates between polls (`deltaMs > maxTickDeltaMs`, default `30_000 ms`), clamp or finalize the open session rather than crediting hours of sleep time as active gameplay.
4. **Coalescing Alt-Tabs**: Brief switches away from the game shorter than `coalesceGapMs` (default `60 s`) keep the same session open without adding the away time to `activeMs`.
5. **Minimum Session Filter**: Sessions shorter than `minSessionMs` (default `15 s`) are discarded on close so accidental launches don't pollute history.
6. **Midnight Rollover**: Summary aggregations split multi-day sessions accurately across local calendar day boundaries (or record daily buckets per session) so "Active Today" is exact even after playing past `00:00`.
7. **Crash Recovery**: Open active sessions checkpoint to storage periodically (every `30 s`). On restart, any unclosed session from a prior crash is cleanly finalized at its `lastCheckpointAtMs`.

---

## 4. Platform & Game Discovery Adapters (`src/platform/`)

### Interfaces
```ts
export interface DiscoveredGame {
  externalId: string;
  source: 'steam' | 'epic' | 'gog' | 'xbox' | 'custom';
  title: string;
  installDir: string;
  executableHints: string[];
  iconPath?: string;
}

export interface LibraryScannerAdapter {
  scanInstalledGames(): Promise<DiscoveredGame[]>;
}

export interface TrackerAdapter {
  readonly mode: 'windows-live' | 'demo';
  getSnapshot(): Promise<TrackerSnapshot>;
}
```

### Windows Discovery Sources (`src/platform/windows/`)
- **Steam**: Parse `libraryfolders.vdf` + each library's `steamapps/appmanifest_*.acf` (`appid`, `name`, `installdir`), excluding common redistributables (Steamworks Common Redistributables, Proton, etc.).
- **Epic Games**: Parse `%ProgramData%/Epic/EpicGamesLauncher/Data/Manifests/*.item` JSON manifests (`AppName`, `DisplayName`, `InstallLocation`, `LaunchExecutable`).
- **GOG Galaxy**: Read non-elevated registry uninstall entries under `HKLM\SOFTWARE\WOW6432Node\GOG.com\Games` (`gameID`, `gameName`, `path`, `exe`).
- **Xbox / Microsoft Store**: Enumerate installed gaming packages safely via read-only static PowerShell `Get-AppxPackage` query filtered to known gaming folders (optional non-blocking best-effort).
- **Custom**: User-added `.exe` paths via Electron native file picker.
- **Deduplication**: Normalize paths (lowercase, forward slashes, trimmed) and match running executables by exact full path first, then install-directory prefix, then configured executable hint.

### Windows Foreground & Idle Tracker
- Uses a static, read-only helper (no string interpolation of user input) invoking Win32:
  - `GetForegroundWindow()`
  - `GetWindowThreadProcessId()` -> process image path & name
  - `GetLastInputInfo()` -> global idle duration in milliseconds (timestamp diff only; **zero** keystrokes or coordinates read)

### Demo / CI Adapter (`src/platform/demo/`)
- Provides a deterministic curated library (e.g., *Hades II*, *Hollow Knight*, *Cyberpunk 2077*, *Balatro*, *Celeste*, *Elden Ring*) and controllable tracker snapshot feed so development on Linux/macOS and Playwright E2E tests exercise the exact same core engine and IPC flow.

---

## 5. Data Model & Storage (`src/storage/`)

### Schema Version 1
```ts
export interface GameRecord {
  id: string;                 // Stable UUID or deterministic source:externalId
  title: string;
  source: 'steam' | 'epic' | 'gog' | 'xbox' | 'custom';
  installDir: string;
  executablePaths: string[];  // Normalized matching paths
  excluded: boolean;
  idleThresholdOverrideMs: number | null;
  notes: string;
  tags: string[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SessionRecord {
  id: string;
  gameId: string;
  startedAtMs: number;
  endedAtMs: number | null;   // null while active/checkpointed
  lastCheckpointAtMs: number;
  activeMs: number;
  idleExcludedMs: number;
  dailyBuckets: Record<string, number>; // "YYYY-MM-DD" -> activeMs
  status: 'active' | 'completed' | 'recovered';
}

export interface AppSettings {
  idleThresholdMs: number;       // Default: 300_000 (5 min)
  pollIntervalMs: number;        // Default: 2_000 (2 s)
  minSessionMs: number;          // Default: 15_000 (15 s)
  coalesceGapMs: number;         // Default: 60_000 (60 s)
  maxTickDeltaMs: number;        // Default: 30_000 (30 s)
  launchOnStartup: boolean;      // Default: false
  minimizeToTray: boolean;       // Default: true
  adapterMode: 'auto' | 'demo';  // Default: 'auto'
}

export interface PlayShelfDatabase {
  schemaVersion: 1;
  games: GameRecord[];
  sessions: SessionRecord[];
  settings: AppSettings;
}
```

### Repository Interface
- `PlayShelfStore` interface defines `getState()`, `upsertGames()`, `addCustomGame()`, `updateGame()`, `removeGame()`, `saveSession()`, `deleteSession()`, `updateSettings()`, `exportData()`, `clearAllData()`.
- Initial implementation: `JsonFileStore` using atomic write (`write temp file -> fsync -> rename`) inside Electron `userData/playshelf-data.json`.
- Future swap: `SqliteStore` implements the same `PlayShelfStore` interface without changing core or UI code.

---

## 6. Scalability & Extension Hooks

To support upcoming features cleanly:
1. **Event Bus (`src/core/events.ts`)**: Typed domain events (`session:started`, `session:tick`, `session:idle`, `session:resumed`, `session:ended`, `library:updated`) so future widgets (goals, streaks, Discord RPC, notifications, achievement trackers) subscribe without coupling to the engine.
2. **Renderer Module Registry (`src/renderer/modules/registry.ts`)**: Sidebar navigation items, Overview widgets, and Game Detail tabs register via a typed descriptor so new views plug in cleanly.
3. **Storage Migrations (`src/storage/migrations.ts`)**: Ordered, tested schema version upgrades.
4. **Adapter Registry (`src/platform/`)**: Additional launchers (Battle.net, Ubisoft Connect, Lutris/Heroic on Linux) implement `LibraryScannerAdapter`.

---

## 7. Security, Privacy & CI Constraints

- **Human-Only Zones**: See `docs/HUMAN_ONLY_ZONES.md`.
- **Safety & Privacy**: See `docs/SAFETY.md` (offline-first, $0 API budget, zero telemetry, Electron sandbox enforced).
- **Branch Protection**: `Divyansh59/GA-Test-001` is a **public repository**, so GitHub server-side branch protection rules on `main` are available. Recommended rule set on `main`:
  - Require pull request reviews before merging (with `CODEOWNERS` review for Human-Only Zones).
  - Require status checks from `.github/workflows/ci.yml` (`Secret & Governance Scan`, `Lint, Types, Unit & Security Audit`, `Playwright E2E`).
  - Block direct pushes and force pushes to `main`.

---

## 8. Acceptance Criteria (Binding Before Code)

| ID | Criterion | Verification |
| --- | --- | --- |
| **AC-01** | Opening the app in Desktop or Demo mode displays the Overview view with zero console errors and a calm dark minimalistic layout (no banned visual tropes). | Playwright E2E |
| **AC-02** | When a matched game enters foreground and input is active, a session transitions to `Active` and increments `activeMs` accurately on each tick. | Unit + Playwright E2E |
| **AC-03** | When `idleDurationMs >= idleThresholdMs`, the tracker transitions to `IdlePaused`; `activeMs` stops increasing and `idleExcludedMs` increases instead. | Unit + Playwright E2E |
| **AC-04** | When input resumes on the same game, the tracker transitions back to `Active` within the same session without losing prior active time. | Unit + Playwright E2E |
| **AC-05** | Brief alt-tabs shorter than `coalesceGapMs` do not split a session and do not credit away time to `activeMs`. | Unit |
| **AC-06** | System sleep/hibernate gaps (`deltaMs > maxTickDeltaMs`) do not credit sleep duration as active playtime. | Unit |
| **AC-07** | Sessions shorter than `minSessionMs` are discarded on close. | Unit |
| **AC-08** | Multi-day sessions crossing local midnight split active playtime accurately into `dailyBuckets` (`YYYY-MM-DD`). | Unit |
| **AC-09** | Unclosed sessions from an unexpected crash are recovered cleanly on startup at `lastCheckpointAtMs` with status `recovered`. | Unit |
| **AC-10** | Steam `.vdf`/`.acf` (with `HKCU\SOFTWARE\Valve\Steam` discovery and `StateFlags` fully-installed check), Epic `.item`, GOG registry (`dependsOn` DLC exclusion), and Xbox Appx/GDK (`MicrosoftGame.config` `<Game>` check in root or `Content\`, excluding `NonRemovable`/framework/resource/bundle/`System` packages and non-game Store/Microsoft apps, plus extracting display title and `Executable` hint) discover **strictly actual installed games**, skip redistributables, DLCs, runtimes, tools, and 24/7 background apps/launchers (e.g. `Wallpaper Engine`, `Riot Client`, `Battle.net`, `Ubisoft Connect`, `EA App`, `Epic Games Launcher`, `Rockstar Games Launcher`, `GOG Galaxy`), and handle malformed input gracefully without crashing. Direct/pre-installed standalone executables remain explicit user-added entries (`custom`, displayed as **`Standalone`**) to avoid false positives from scanning `Program Files`. | Unit |
| **AC-11** | Library supports search, source filtering, sorting, grid/list toggle, rescan, and adding a custom game via UI. | Playwright E2E |
| **AC-12** | Game Detail displays accurate active vs idle totals, 14-day chart, session log, notes editing, and per-game idle threshold override. | Playwright E2E |
| **AC-13** | Destructive actions (delete session, remove game, clear all data) require explicit confirmation modal and persist cleanly (**Human-Only Zone**). | Unit + Playwright E2E |
| **AC-14** | Export JSON/CSV produces valid, well-formed data reflecting current library and sessions; settings changes persist across reloads. | Unit + Playwright E2E |
| **AC-15** | Stage 1 Real Game Art identifies each scanned game by launcher ID (`steam`, `gog`, `epic`, `xbox`, `custom`) and resolves `cover` (vertical), `hero` (wide key art), `logo`, and `icon` strictly in order: **local launcher files → official store sources → IGDB (optional user-supplied credentials)**. | Unit (`artwork-pipeline.test.ts`) |
| **AC-16** | Fetched/copied artwork is validated by magic bytes and size cap (`<= 10 MiB`), cached atomically under `userData/art-cache/<safeKey>/`, served via strict read-only `playshelf-art://` protocol (path traversal blocked), and works offline. | Unit + IPC contract test |
| **AC-17** | Manual match correction lets the user override a game's matched launcher/store ID or supply a local image file, and subsequent automatic rescans preserve manual overrides. | Unit + IPC contract test |
| **AC-18** | Zero AI-generated game art, zero embedded API secrets, and zero colored/drawn placeholder files written to the artwork cache; every missing or failed asset is explicitly reported per game and per asset slot. | Unit + Governance |

---

## 9. Small-PR Implementation Roadmap

| PR | Branch | Scope | Human-Only Zone? |
| --- | --- | --- | --- |
| **PR #1** | `chore/spec-and-conventions` | `AGENTS.md`, `docs/SPEC.md`, `docs/ACCEPTANCE_TESTS.md`, `docs/BUG_LEDGER.md`, `docs/HUMAN_ONLY_ZONES.md`, `docs/SAFETY.md`, `.github/workflows/ci.yml`, PR template, `.gitignore` | CI workflow review |
| **PR #2** | `chore/app-scaffold` | Electron + React + TS + Vite + Vanilla CSS tokens + ESLint + Vitest + Playwright configs + hardened `main`/`preload` IPC skeleton | Electron security flags & IPC |
| **PR #3** | `feat/core-tracking-engine` | `src/core/` state machine, event bus, midnight bucketing, crash recovery + Vitest suite (`>= 85%` coverage) | No |
| **PR #4** | `feat/storage-repository` | `src/storage/` atomic JSON repository, migrations, export/import, destructive ops + Vitest suite (`>= 80%` coverage) | Data deletion & migrations |
| **PR #5** | `feat/platform-adapters` | `src/platform/windows/` manifest parsers & Win32 tracker + `src/platform/demo/` simulator + parser unit tests | OS hooks & subprocess safety |
| **PR #6** | `feat/minimal-ui` | `src/renderer/` Overview, Library, Game Detail & Sessions, Settings, module registry, responsive design system | ConfirmDangerDialog |
| **PR #7** | `test/e2e-and-windows-build` | Playwright E2E suite covering `AC-01`–`AC-14`, Windows NSIS packaging job (`windows-latest`), final audit & Bug Ledger update | CI/packaging review |
| **PR #12** | `feat/stage1-real-game-artwork` | **Stage 1 (The Collector's Shelf)**: real multi-source game artwork pipeline (local launcher files → official store sources → optional BYO IGDB), atomic cache, `playshelf-art://` protocol, manual match fix IPC, CLI report script, zero AI art | `src/main/*`, IPC, storage schema |
| **PR #13+** | `feat/collectors-shelf-*` | Visual redesign (after Stage 1 real art report is reviewed & approved by the user): edge-to-edge hero + flip clock, tilting physical cases shelf, Library cover wall & spine view, Stats story + cassette tape timeline, Sessions memory journal + ticket stubs, quiet Settings | TBD per screen |

