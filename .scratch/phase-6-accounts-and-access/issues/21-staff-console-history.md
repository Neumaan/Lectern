# 21. Open the staff console with configuration history

Status: done

**What to build** — Staff open `/admin` and `/admin/config` and review configuration history.

**Blocked by** — [20 Serve configuration commands to verified staff](20-staff-config-commands.md)

[Phase 6 · Staff identity and stronger authentication](../spec.md#staff-identity-and-stronger-authentication) · [Round 1](../decisions.md#round-1-decisions) Q9

- [x] Serve `/admin` and `/admin/config` on the workspace host behind the session guard and the staff checks. A signed-in non-staff visitor and a signed-out visitor get the same responses as for a missing workspace path.
- [x] Show configuration history and the active version through the existing command interface, with `@acme/ui` controls, published copy and the shared route states.
- [x] Add built-stack Playwright tests for a staff member with `config:history`, a customer and a staff member without the permission.

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: `apps/web/src/staff-console-page.e2e.ts`.
