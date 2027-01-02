# AGENTS.md — PlayShelf Engineering Conventions

This file defines the binding rules for all AI coding agents and human contributors working on **PlayShelf**, a minimalistic, scalable Windows active-playtime tracker.

---

## 1. Tech Stack & Architecture

| Layer | Choice | Notes |
| --- | --- | --- |
| **Desktop Shell** | Electron (Windows primary) | `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` |
| **Renderer UI** | React 19 + TypeScript + Vite | Strict TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`) |
| **Styling** | Vanilla CSS + CSS custom properties | Design tokens in `src/renderer/styles/tokens.css`. No Tailwind unless explicitly requested. |
| **Core Engine** | Pure TypeScript (`src/core/`) | Zero Electron, Node, or DOM imports. Testable in isolation. |
| **Storage** | Repository interface (`src/storage/`) | Atomic schema-versioned JSON first; SQLite adapter swap ready (`better-sqlite3`). |
| **Platform Layer** | Adapter interface (`src/platform/`) | `windows/` uses Win32 foreground window + idle time + launcher manifests; `demo/` runs on Linux/macOS/CI. |
| **Packaging** | `electron-builder` (NSIS) | Windows `.exe` built via `windows-latest` GitHub Actions runner. |
| **Lint & Types** | ESLint (flat config) + `tsc --noEmit` | Zero warnings allowed in CI. |
| **Unit Tests** | Vitest + V8 coverage | >= 85% line/branch coverage on `src/core/`, >= 80% on `src/storage/`. |
| **E2E Tests** | Playwright | Verifies every `AC-*` criterion from `docs/SPEC.md`. |
| **Security Scans** | `npm audit` + secret scan | High/critical advisories block merge. |

---

## 2. Style & Code Rules

1. **Strict TypeScript**: No `any`, no non-null assertions (`!`) without a documented invariant, no implicit `any`.
2. **Modular Boundaries**:
   - `src/core/` must never import from `electron`, `node:*`, `react`, or `src/platform/`.
   - `src/renderer/` must never access Node APIs or filesystem directly; all native calls go through the typed IPC bridge (`window.playshelfApi`).
   - Every IPC channel name and payload schema must be defined in `src/shared/ipc-contracts.ts` and validated at the main-process boundary.
3. **PlayShelf v2 UI/UX Rules (User-Approved Redesign)**:
   - Dark Fluent-inspired gaming palette: charcoal `#0B0D12`, surface `#151922`, elevated `#1D2330`, violet accent `#7C5CFF` (`#6A48F5` button fill / `#9B84FF` link text for WCAG AA `>= 4.5:1`), mint `#34D399` for live tracking, amber `#F59E0B` for paused/idle.
   - Offline-bundled typography: `Space Grotesk` (headings), `Inter` (body), `JetBrains Mono` (`tabular-nums` timers & durations).
   - 8-point spacing system, bento grid, custom frameless title bar, `lucide-react` icons, platform badges, cover art with seeded fallbacks, blurred hero backdrop, skeleton loaders, and visible `:focus-visible` states.
   - Every interactive control must have a unique, descriptive `id` or `data-testid` for Playwright accessibility and testing.
4. **Comments & Docs**: Keep existing comments and docstrings unrelated to your changes intact. Add JSDoc to public interfaces and non-obvious invariants.
5. **Scalability First**: New product features must register cleanly as modules via the feature/module registry (`src/renderer/modules/` and `src/core/plugins/`) rather than bloating core components.

---

## 3. Mandatory Workflow (All Changes)

1. **Spec First**: Update `docs/SPEC.md` and `docs/ACCEPTANCE_TESTS.md` before writing production code for any new feature or behavior change.
2. **Small PRs**: Every change lives on a short-lived feature branch (`feat/...`, `fix/...`, `chore/...`, `docs/...`) targeting `main`. Aim for <= 300–400 net changed lines per PR so humans can review every diff line by line.
3. **No Direct Pushes to `main`**: Never commit or push directly to `main`.
4. **Human-Only Zones**: Any PR touching files listed in `docs/HUMAN_ONLY_ZONES.md` (auth, payments, destructive data deletion, OS permissions, Win32/native hooks, Electron security flags) requires explicit human line-by-line review and label/acknowledgment before merge.
5. **Bug Ledger**: Whenever an agent makes a mistake (logic bug, wrong assumption, broken test, security gap, workflow miss), log it immediately in `docs/BUG_LEDGER.md` with root cause, how it was caught, and the fix.
6. **Safety Basics**: Never place secrets, tokens, or credentials in code, tests, logs, prompts, or commits. Follow `docs/SAFETY.md` for API budget caps, zero telemetry, and sandboxed permissions.

---

## 4. Forbidden Actions

- Pushing directly to `main` or force-pushing shared branches.
- Merging a PR without human review/approval.
- Disabling Electron security (`nodeIntegration: true`, `contextIsolation: false`, `sandbox: false`, disabling webSecurity).
- Skipping, deleting, or weakening CI gates, lint rules, coverage thresholds, or acceptance tests to make a build green.
- Executing arbitrary shell strings built from unvalidated user input or game titles/paths (always use argv arrays or strictly validated inputs).
- Storing or transmitting user game history, file paths, or telemetry to any external server without explicit user opt-in and a reviewed spec.
- Committing `.env*`, API keys, tokens, signing certificates, or local user data files.

---

## 5. Definition of Done

A PR is **Done** only when ALL of the following are true:

- [ ] Matches an approved spec section and maps to explicit `AC-*` IDs in `docs/SPEC.md`.
- [ ] Corresponding acceptance/unit/E2E tests are added or updated and passing.
- [ ] `npm run lint` passes with zero errors and zero warnings.
- [ ] `npm run typecheck` passes cleanly (`tsc --noEmit`).
- [ ] `npm run test:unit` passes and meets coverage thresholds (`>= 85%` on `src/core/`, `>= 80%` on `src/storage/`).
- [ ] `npm run test:e2e` (Playwright) passes for all affected flows.
- [ ] Dependency/security scan (`npm audit --audit-level=high`) and secret scan pass.
- [ ] Any mistake made during development is logged in `docs/BUG_LEDGER.md`.
- [ ] Human-Only Zone checklist in PR template is completed if applicable.
- [ ] Diff is small, clean, and ready for human review.
