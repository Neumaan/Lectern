# 19. Deliver public settings through R2

Status: ready-for-agent

**What to build** — In staging and production, public bootstrap reads its settings copy from the R2 settings bucket. Before this ticket, those environments return the typed 503.

**Blocked by** — [08 Recover public settings across restarts](08-settings-delivery.md), [09 Keep tenant objects private in R2](09-private-objects.md)

[Phase 5 · Data and process behavior](../spec.md#data-and-process-behavior) · [Decisions](../decisions.md)

- [x] Implement ticket 08's public copy storage contract (`apps/api/src/public-copy-storage.test.ts`) on ticket 09's R2 adapter in `@acme/storage`. Use conditional `If-None-Match` and `If-Match` writes. Run the contract against the approved fake R2 server.
- [x] Add the settings-bucket variables to the API's zod-validated env module, separate from the tenant bucket's binding and credentials. Align ticket 09's staging exercise with the variable names this ticket chooses.
- [x] Point `pnpm settings:init` at the R2 copy for hosted environments, so initializing twice cannot overwrite the copy. Document the one-time local `APP_ENVIRONMENT=local pnpm settings:init` step in `docs/testing.md`.

## Comments

On 2026-12-25, the project owner decided to create this ticket. Ticket 08 left hosted environments without durable settings storage, and ticket 09 added the R2 client this ticket reuses.

On 2026-12-25, the settings copy moved to R2 for hosted environments. `@acme/storage` gained `createR2ConditionalObject`. It reuses ticket 09's signer and `@acme/http` call path. Reads return the body and the provider's ETag. Writes send `If-None-Match: *` or `If-Match: <etag>` as unsigned headers on the presigned URL. A 412, a 404 (an `If-Match` on a deleted key) or a 409 (a concurrent conditional write) is reported as `precondition_failed`. Other provider failures surface as typed `@acme/http` errors without the URL. The API's `createR2CopyStorage` stores the copy as `public-settings.json` in the settings bucket. The API reads the bucket from `PUBLIC_SETTINGS_R2_ENDPOINT`, `PUBLIC_SETTINGS_R2_BUCKET`, `PUBLIC_SETTINGS_R2_ACCESS_KEY_ID` and `PUBLIC_SETTINGS_R2_SECRET_ACCESS_KEY` through `loadSettingsBucketEnv` in `apps/api/src/env.ts`. The names match the ones ticket 09 assumed. Its staging exercise now reads the settings binding through the same function, and its shared-bucket and shared-key guard is unchanged. Variables must be set all together or not at all. Invalid values are reported by field name only. When the binding is present, `start()` serves bootstrap from the R2 copy. Without it, the production profile still returns the typed 503. `pnpm settings:init` targets the bucket whenever it is bound and requires it in staging and production. A failed init now names the typed failure, such as `UpstreamFailure`, instead of logging an empty reason. `docs/testing.md` documents the one-time local `APP_ENVIRONMENT=local pnpm settings:init` step and the hosted variables.

### Verified

- The approved fake in `tests/fakes/r2-bucket-server.ts` now honors S3 conditional writes and returns quoted-MD5 ETags. Its own test pins the 200, 412 and 404 outcomes and the ETag values. Ticket 08's contract in `apps/api/src/public-copy-storage.test.ts` now runs unchanged against both the file adapter and the R2 adapter over the fake, including three writers racing on one ETag. Breaking the adapter by dropping the conditional headers or the 404 and 409 mapping made the contract fail.
- An offline `start()` with the production profile and a bound fake bucket served bootstrap from the R2 copy, not from `PRODUCT_SETTINGS_JSON`. The unbound case still returns 503. A hosted init wrote once, a repeat with other settings left the object unchanged, and neither log contained the secret.
- Ran the real CLI twice in `APP_ENVIRONMENT=staging` against a fake bucket. The first run exited 0 with `"status":"initialized"`. The second exited 0 with `"status":"already_initialized"`. The fake recorded `PUT 200` then `PUT 412` and held only `public-settings.json`.
- `pnpm check` (225 files, 706 tests), `pnpm knip`, `pnpm dup` (0 clones), `pnpm deps:check` and `pnpm test:e2e` (37 passed) all passed.

### Remaining for staging

- The adapter has not run against real R2. Live R2 conditional-header behavior on presigned URLs, including whether R2 accepts unsigned `If-Match` and `If-None-Match`, is unverified. Tickets [13](13-migrate-staging.md) and [15](15-live-proof.md) own creating the bucket and its token, loading the four variables from Infisical, running the live init and its repeat, and proving restart recovery and stale-version rejection.
- The API does not read the tenant-object bucket yet, so the API cannot apply the shared-bucket guard. Only the staging exercise applies it. The guard belongs in the API env module once tenant objects are wired into the API.
