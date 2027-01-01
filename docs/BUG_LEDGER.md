# Bug Ledger

Every mistake made by an AI agent (or discovered during review/testing) is logged here immediately. This file is the project's proof of oversight and continuous improvement.

## How to Log an Entry

Append a new row to the table below with:
- **ID**: Sequential (`BUG-001`, `BUG-002`, ...)
- **Date**: ISO date (`YYYY-MM-DD`)
- **PR / Branch**: Where it occurred
- **Category**: `spec` | `logic` | `ui` | `security` | `test` | `git/workflow` | `env`
- **Mistake**: Concise description of what the agent got wrong
- **How Caught**: Test, linter, CI gate, command output, or human review
- **Fix**: Exact change made to resolve it
- **Prevention**: Rule, test, or check added to prevent recurrence

---

## Log

| ID | Date | PR / Branch | Category | Mistake | How Caught | Fix | Prevention |
| --- | --- | --- | --- | --- | --- | --- | --- |
| BUG-001 | 2027-01-01 | `chore/spec-and-conventions` | `git/workflow` | Assumed `origin/main` existed locally in a single-branch clone tracking only `initial`; `git checkout -b ... origin/main` exited 128. | Command output (`fatal: 'origin/main' is not a commit`) | Verified remote refs with `git ls-remote origin`, fetched `main:refs/remotes/origin/main`, then branched from `origin/main`. | Always run `git show-ref` / verify default branch ref before branching in a fresh clone. |
| BUG-002 | 2027-01-01 | `chore/spec-and-conventions` | `env` | Initially planned to configure GitHub server-side branch protection on `main`, without first verifying repo visibility/tier; API returned HTTP 403 because `GA-Test-001` is private on a free plan. | `gh api repos/Divyansh59/GA-Test-001/branches/main/protection` returned HTTP 403 | Documented the platform constraint clearly in `docs/SPEC.md` and CI setup; rely on PR workflow, `.github/workflows/ci.yml`, `CODEOWNERS`, and human review discipline until upgraded or made public. | Check repository visibility/plan capabilities before committing to server-side GitHub settings. |

---

## Summary Metrics

- **Total Logged**: 2
- **Open**: 0
- **Resolved**: 2
- **Human-Only Zone Incidents**: 0
