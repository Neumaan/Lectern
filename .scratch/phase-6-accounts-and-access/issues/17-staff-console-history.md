# 17. Open the staff console with configuration history

Status: needs-info

**What to build** — Staff open `/admin` and `/admin/config` and review configuration history.

**Blocked by** — [16 Serve configuration commands to verified staff](16-staff-config-commands.md)

**Waiting on** — [OQ-10 Staff console host](../decisions.md#oq-10-staff-console-host)

[Phase 6 · Staff identity and stronger authentication](../spec.md#staff-identity-and-stronger-authentication) · [Decisions](../decisions.md)

- [ ] Serve `/admin` and `/admin/config` on the agreed host behind the session guard and the staff checks. A signed-in non-staff visitor and a signed-out visitor get the same responses as for a missing workspace path.
- [ ] Show configuration history and the active version through the existing command interface, with `@acme/ui` controls, published copy and the shared route states.
- [ ] Add built-stack Playwright tests for a staff member with `config:history`, a customer and a staff member without the permission.

## Comments
