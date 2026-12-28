# 13. Grant staff permissions to verified accounts

Status: ready-for-agent

**What to build** — The owner grants and revokes staff permissions, and the server builds the staff actor from the verified account, its grants and the operations tenant.

**Blocked by** — [02 Resolve the account on every private request](02-resolve-principal.md)

[Phase 6 · Staff identity and stronger authentication](../spec.md#staff-identity-and-stronger-authentication) · [Decisions](../decisions.md)

- [ ] Add `app.staff_grants` and the append-only `app.staff_grant_audit` in one additive migration, with constraints limiting permissions to `config:history`, `config:publish`, `config:rollback` and `ops:readiness`.
- [ ] Add a `tooling/` CLI that grants or revokes one permission with a required reason, using the direct migration credentials. It writes an audit row and prints no provider identifier.
- [ ] Add the `OPERATIONS_TENANT_ID` Deployment setting, validated as a `TenantId`, and declare it in the staging inventory. Build the existing `ConfigActor` from the principal, the current grants and that tenant.
- [ ] Test that a revoked grant takes effect on the next request, that two staff members write to one version history, and that a customer principal never becomes a staff actor.

## Comments
