# 08. Recover public settings across restarts

Status: ready-for-agent

**What to build** — Public bootstrap survives an API restart without waking Neon or accepting an older published settings version.

**Blocked by** — [01 Start the stack with isolated settings](01-isolate-environments.md)

[Phase 5 · Data and process behavior](../spec.md#data-and-process-behavior) · [Decisions](../decisions.md)

- [x] Verify explicit first initialization with isolated storage. A repeat cannot overwrite existing settings. Neither startup nor deployment implicitly seeds a copy.
- [x] Exercise conditional contention, equal-version replay, conflicting content and delayed delivery. Assert the newest valid version wins and repair does not duplicate history.
- [x] Run warm and cold failure tests for corrupt or unavailable copies. Verify memory fallback only after valid data, typed cold failure and recovery after repair with Postgres stopped.

## Comments

The public settings store now writes through a conditional copy storage interface that follows R2 semantics. `If-None-Match: *` creates a copy only when absent, and `If-Match` replaces only the copy the writer last read. Local and CI use the file adapter in `apps/api/src/public-copy-storage.ts`. Its conditional writes are atomic within one process, and one API process owns the file. Delivery re-reads after a lost write and gives up as `pending_delivery` after three attempts. It never lowers the version. An equal-version replay with identical content is reported as delivered without a write. Different content at the same version is refused, left in place and logged as `CONFLICTING_COPY`. After the store reads a valid copy, it serves that copy from memory while the durable copy is corrupt, missing or unreadable. It ignores an older copy. Before any valid read, bootstrap returns the typed `SERVICE_UNAVAILABLE` 503 while liveness stays 200.

`pnpm settings:init` is the explicit fresh-setup command. It writes version 0 from `PRODUCT_SETTINGS_JSON` or, for the local profile only, the defaults. A repeat logs `already_initialized` and changes nothing. Hosted file targets are refused. Neither API startup nor `pnpm dev`/`pnpm start` creates a copy. After a fresh checkout, run `APP_ENVIRONMENT=local pnpm settings:init` once before `pnpm dev` or `pnpm start`. Otherwise bootstrap reports unavailable. Outside the local profile, the API no longer serves `PRODUCT_SETTINGS_JSON` from memory. Without a durable copy, bootstrap is unavailable.

### Verified

- Offline Vitest through the store, storage adapter, init command, Fastify and the PGlite settings service. These cover create-only initialization and its repeat, a write lost to a newer competitor, four racing deliveries plus a delayed older one ending at the newest version, bounded contention, equal-version replay and conflicting content. They also cover warm fallback through corrupt and unreachable copies, refusal of an older copy, cold 503 after a restart with a corrupt copy and recovery once a valid copy returns with no database. Authorized repair restores an invalidated copy with one version and one audit row and leaves a conflicting copy untouched. A production-profile `start()` without a durable copy returns 503 and never serves the env settings.
- Each new test failed first or was confirmed load-bearing by breaking the code it covers (the conflict branch, the `If-Match` check, the memory fallback).
- Ran the real command twice against an isolated path. The first run logged `"status":"initialized"`; the second logged `"status":"already_initialized"` and left `appName: "Lectern"` unchanged.
- All 37 built-stack Playwright tests passed with Postgres stopped.

### Remaining for staging

- No R2 adapter exists yet, so staging and production have no durable copy and bootstrap there returns the typed 503 until one lands. It must satisfy the contract in `apps/api/src/public-copy-storage.test.ts`. It needs SigV4 signing over `@acme/http` or an approved SDK, and ticket 09 needs the same client for tenant objects. [Ticket 13](13-migrate-staging.md) is blocked on it and on the init command gaining an R2 target.
- Live initialization, repeat protection and restart recovery on the private R2 bucket belong to tickets [13](13-migrate-staging.md) and [15](15-live-proof.md).

On 2026-12-25, [ticket 19](19-settings-in-r2.md) superseded the "No R2 adapter exists yet" note above. The R2 adapter now runs this ticket's storage contract, and `pnpm settings:init` writes to the R2 copy in hosted environments.
