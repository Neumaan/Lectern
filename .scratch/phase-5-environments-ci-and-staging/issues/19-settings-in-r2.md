# 19. Deliver public settings through R2

Status: ready-for-agent

**What to build** — In staging and production, public bootstrap reads its settings copy from the R2 settings bucket. Before this ticket, those environments return the typed 503.

**Blocked by** — [08 Recover public settings across restarts](08-settings-delivery.md), [09 Keep tenant objects private in R2](09-private-objects.md)

[Phase 5 · Data and process behavior](../spec.md#data-and-process-behavior) · [Decisions](../decisions.md)

- [ ] Implement ticket 08's public copy storage contract (`apps/api/src/public-copy-storage.test.ts`) on ticket 09's R2 adapter in `@acme/storage`. Use conditional `If-None-Match` and `If-Match` writes. Run the contract against the approved fake R2 server.
- [ ] Add the settings-bucket variables to the API's zod-validated env module, separate from the tenant bucket's binding and credentials. Align ticket 09's staging exercise with the variable names this ticket chooses.
- [ ] Point `pnpm settings:init` at the R2 copy for hosted environments, so initializing twice cannot overwrite the copy. Document the one-time local `APP_ENVIRONMENT=local pnpm settings:init` step in `docs/testing.md`.

## Comments

On 2026-12-25, the project owner decided to create this ticket. Ticket 08 left hosted environments without durable settings storage, and ticket 09 added the R2 client this ticket reuses.
