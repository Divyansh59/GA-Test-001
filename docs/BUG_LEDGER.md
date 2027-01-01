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
| — | — | — | — | *No real bugs logged yet.* | — | — | — |

---

## Summary Metrics

- **Total Logged**: 0
- **Open**: 0
- **Resolved**: 0
- **Human-Only Zone Incidents**: 0
