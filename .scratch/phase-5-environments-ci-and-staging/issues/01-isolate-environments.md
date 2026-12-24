# 01. Start the stack with isolated settings

Status: ready-for-agent

**What to build** — A developer can launch the same build safely in local, CI and staging modes and validate production inputs offline.

**Blocked by** — None (can start immediately)

[Phase 5 · Environment and operator access](../spec.md#environment-and-operator-access) · [Decisions](../decisions.md)

- [ ] Start a frozen clean checkout and verify the built browser reads typed public settings with Postgres stopped.
- [ ] Reject missing or mismatched inputs before serving traffic. Report field names without values and prove browser output contains no server secrets.
- [ ] Exercise the four environment and profile combinations, including rejected hosted test authentication and operator harness settings. Document startup, reset and validation commands.

## Comments
