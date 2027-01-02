# Safety Basics & Operational Guardrails

## 1. Secrets Management

- **Zero secrets in agent context**: Never paste API keys, signing certificates, GitHub tokens, OAuth secrets, or `.env` contents into prompts, chat, code, tests, fixtures, or commit messages.
- **No `.env` commits**: `.gitignore` blocks `.env`, `.env.*` (except `.env.example`), `*.pfx`, `*.pem`, `*.key`, and local data stores.
- **CI Secret Scanning**: Pull requests run automated pattern scanning for common credential prefixes and private keys before merge.
- **Local-First v1**: PlayShelf v1 requires **zero API keys and zero external network calls**. Any future integration (e.g., Steam Web API, IGDB artwork fetch) must use user-supplied keys stored solely via OS secure storage (`safeStorage` / Windows Credential Manager) and proxied through a dedicated, human-reviewed PR.

## 2. API Budget & Cost Caps

- **PlayShelf v1 Runtime API Cost**: **$0 / month** (100% offline local tracking; no cloud DB, no paid LLM or metadata API calls).
- **CI Minutes Cap**: Keep workflows fast (path-filtered docs checks, caching `npm` dependencies, Windows packaging only on release/manual or `main` pushes/opt-in PR labels) to stay well within GitHub Actions free-tier quotas.
- **Future External API Policy**: Before introducing any metered third-party API (e.g., game metadata enrichment, AI insights), define:
  1. Hard monthly spend cap and provider alert threshold.
  2. Local caching TTL and rate limiter in the adapter layer.
  3. Graceful offline fallback when the cap is reached or network is unavailable.

## 3. Agent & Runtime Sandboxing

- **Repository Permissions**: Agents work strictly on feature branches and open pull requests; direct pushes to `main` and self-merges are forbidden.
- **Electron Renderer Sandbox**:
  - `nodeIntegration: false`
  - `contextIsolation: true`
  - `sandbox: true`
  - Strict Content Security Policy (`default-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' data:`)
  - Minimal typed preload bridge (`window.playshelfApi`) exposing only explicitly allow-listed IPC methods.
- **OS Least Privilege**:
  - PlayShelf runs as a standard non-administrator Windows user.
  - Tracking only reads the active foreground window PID/executable name and global idle duration (`GetLastInputInfo`) — **never** keystrokes, clipboard contents, screenshots, or memory of game processes.
- **Privacy Guarantee**:
  - PlayShelf does **not** act as a keylogger. Idle detection uses Windows `GetLastInputInfo` (last input timestamp only, zero key codes or mouse coordinates recorded).
  - All playtime data stays locally on disk inside Electron's `userData` directory.
  - No background telemetry, crash reporters, or analytics SDKs are bundled.
