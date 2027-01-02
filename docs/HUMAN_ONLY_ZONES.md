# Human-Only Review Zones

Per the project workflow, the following areas require **line-by-line human review** before any PR can be merged. Agents may draft changes in these zones only inside dedicated, small PRs that clearly highlight the risk in the PR description.

## Protected Categories

1. **Authentication & Accounts** *(future features)*
   - Any sign-in flow, OAuth callback, session token storage, encryption key handling, or cloud sync credentials.
2. **Payments & Billing** *(future features)*
   - Any checkout flow, license verification, subscription gating, or webhook verification.
3. **Data Deletion & Irreversible Mutations**
   - Clearing all playtime history / resetting the local database.
   - Deleting individual sessions or removing custom game records.
   - Schema migrations that drop or rewrite existing fields.
   - Planned file locations:
     - `src/storage/` (any `delete*`, `clear*`, `reset*`, `migrate*` methods)
     - `src/main/ipc/` (destructive IPC handlers)
     - `src/renderer/components/ConfirmDangerDialog.*`
4. **OS Permissions, Native Hooks & Process Execution**
   - Win32 API calls (`GetForegroundWindow`, `GetWindowThreadProcessId`, `GetLastInputInfo`).
   - Reading Windows registry keys for installed games.
   - Spawning subprocesses (e.g., PowerShell helper scripts) — must use static scripts/argv, never string-interpolated game paths or titles.
   - Auto-launch on Windows startup (`app.setLoginItemSettings`).
   - File picker dialogs and filesystem read/write outside Electron `userData`.
   - Planned file locations:
     - `src/platform/windows/`
     - `src/main/main.ts`
     - `src/main/preload.ts`
     - `src/shared/ipc-contracts.ts`
5. **Electron Security Boundary & Packaging**
   - `BrowserWindow` `webPreferences` (`contextIsolation`, `nodeIntegration`, `sandbox`, `webSecurity`).
   - Content Security Policy (CSP) headers.
   - `electron-builder` permissions, code-signing config, and NSIS installer scripts.
   - Auto-updater config *(future)*.
6. **CI/CD & Branch Rules**
   - `.github/workflows/*`
   - `CODEOWNERS`
   - Dependency lockfile upgrades introducing native binaries or postinstall scripts.

## Human Review Checklist

When a PR touches any zone above, the human reviewer verifies:

- [ ] No unvalidated input reaches filesystem paths, registry paths, IPC handlers, or spawned processes.
- [ ] Destructive data operations require explicit user confirmation and support backup/export first where practical.
- [ ] `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` remain intact.
- [ ] No secrets, tokens, or telemetry endpoints were added.
- [ ] Least-privilege principle is upheld (no admin/elevated privileges required to run PlayShelf).
- [ ] Tests cover both allowed and rejected/error paths.
