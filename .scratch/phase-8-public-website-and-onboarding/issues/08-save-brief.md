# 08. Keep an unfinished brief for seven days

Status: ready-for-agent

**What to build** — An owner who refreshes, signs out or changes device finds the unfinished brief again.

**Blocked by** — [07 Write a brief on the creation screen](07-compose-brief.md)

[Decisions](../decisions.md#round-4-account-and-creation) Q67, Q77

- [ ] Add one migration for a single unfinished brief per account, with row-level security enabled and forced, a length limit and an expiry.
- [ ] Save while typing at a bounded rate. Keep nothing in browser storage. The lifetime is a **Runtime setting**, seven days by default.
- [ ] Two open tabs do not silently overwrite each other. The later one is told that the brief changed.
- [ ] Expired briefs are never returned and are deleted. No chat is created.
- [ ] One account cannot read another account’s brief under the application role. The procedures have access-review rows.

## Comments
