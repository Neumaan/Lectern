# 08. Recover public settings across restarts

Status: ready-for-agent

**What to build** — Public bootstrap survives an API restart without waking Neon or accepting an older published settings version.

**Blocked by** — [01 Start the stack with isolated settings](01-isolate-environments.md)

[Phase 5 · Data and process behavior](../spec.md#data-and-process-behavior) · [Decisions](../decisions.md)

- [ ] Verify explicit first initialization with isolated storage. A repeat cannot overwrite existing settings. Neither startup nor deployment implicitly seeds a copy.
- [ ] Exercise conditional contention, equal-version replay, conflicting content and delayed delivery. Assert the newest valid version wins and repair does not duplicate history.
- [ ] Run warm and cold failure tests for corrupt or unavailable copies. Verify memory fallback only after valid data, typed cold failure and recovery after repair with Postgres stopped.

## Comments
