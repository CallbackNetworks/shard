# ADR-0194: Two reads nobody calls are removed

## Status
Accepted

## Date
2026-12-26

## Context
`GET /api/identities/hub-stats` fed the identity hub and `GET /api/api-keys/agents/summary`
fed the agent panel. Both lost their only caller when the Overview became three angles,
and ADR-0183 kept the endpoints because removing them was a separate act.

Since then nothing has read either one. Both sit under the internal `/api`, which only the
app's own pages can reach in production; neither was offered on `/api/v1` or as an MCP
tool, so no API key could call them. What they kept costing was upkeep: each rule about
counting (ADR-0068, ADR-0089, ADR-0183) had to be applied to them and tested there, and
the agent summary needed its own guard against a status stored before ADR-0175.

## Decision
Both endpoints are removed, with their response types (`IdentityHubOut` and its parts,
`AgentTaskSummary`) and the tests that asked them.

- The agreement tests (`test_progress_agreement.py`, `test_overdue_agreement.py`,
  `test_work_units.py`) lose the one case each that asked the hub. Every surface still
  served is still asked.
- No migration: neither endpoint stored anything.

## Consequences
- A caller of either path gets 404. A project's counts are on `GET /api/v1/summary` and
  `GET /api/v1/projects/{id}/stats`; the tasks assigned to a key are on
  `GET /api/v1/projects/{id}/tasks?assigned_to=`.
- The hub's count of log entries per day for each identity is no longer served. The log
  itself is on `GET /api/activity`.
- ADR-0092 listed `identities/hub-stats` as a read still missing from `/api/v1`. It is
  now gone instead of added.
