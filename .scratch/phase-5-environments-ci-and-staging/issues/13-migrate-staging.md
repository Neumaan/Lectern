# 13. Migrate Neon and initialize staging settings

Status: ready-for-agent

**What to build** — An operator can bring fresh staging online once and safely repeat the release preparation.

**Blocked by** — [08 Recover public settings across restarts](08-settings-delivery.md), [12 Prepare isolated staging services](12-staging-providers.md), [19 Deliver public settings through R2](19-settings-in-r2.md)

[Phase 5 · Release and recovery](../spec.md#release-and-recovery) · [Decisions](../decisions.md)

- [ ] Serialize migrations using the direct migration role. Record versions and verify parallel attempts cannot apply a migration twice. Prove failure stops deployment on a disposable target.
- [ ] Verify restricted pooled runtime access to isolated Neon and initialize a valid private settings projection explicitly. Repeat setup and prove a newer copy is preserved.
- [ ] Verify startup from the synced environment without a live Infisical dependency. Capture only sanitized role, migration and version outcomes.

## Comments

On 2026-12-25, ticket 19 merged at `0c1839c`. Its R2 settings copy sends `If-None-Match: *` and `If-Match` as unsigned headers on a presigned URL, and only the approved fake has checked those conditions. Against the real settings bucket, verify that a second create returns 412, that a replace with a stale ETag returns 412, and that neither one overwrites the copy. [Ticket 19](19-settings-in-r2.md)

On 2026-12-26, the local part of this ticket landed on branch `t3/serialize-migrations`. No box is ticked. Each box needs isolated Neon or live R2, and the Postgres 18 evidence could not run on this machine.

`pnpm db:migrate` takes a database-wide advisory lock on one pinned direct session before it reads the ledger. The lock key, wait and poll interval come from `packages/config/defaults/limits.json`. Staging and production must set `MIGRATION_LOCK_KEY`, `MIGRATION_LOCK_TIMEOUT_MS` and `MIGRATION_LOCK_RETRY_MS`. A waiting runner polls `pg_try_advisory_lock`, so it holds no snapshot that would deadlock the holder's `CREATE INDEX CONCURRENTLY`. A runner that outwaits the lock applies nothing. A failed migration rolls back alone, and earlier versions stay recorded. A session that loses its connection or fails a rollback refuses further work instead of reconnecting without the lock. The command prints one JSON line with the session role, the versions and `migrated`, `failed` or `lock_timeout`, and exits 1 on failure. `pnpm db:verify:runtime` reports whether the pooled runtime role is restricted and exits 1 otherwise. Hosted environments refuse a runtime URL that shares its role or host with the migration URL. The runbook is in [Migrate staging and initialize settings](../../../docs/testing.md#migrate-staging-and-initialize-settings).

### Verified

- On PGlite, the lock is held while migrations apply and released afterwards. A failed migration reports its version, the applied versions and SQLSTATE `22012`. Only the earlier version stays recorded, and a rerun applies the rest. A dropped session fails the run with `MigrationSessionFailure` and opens no second connection. That test failed first, with an unhandled `Connection terminated unexpectedly`. A schema-changing session is reported as unrestricted. Hosted settings reject a missing or out-of-range lock value and a shared runtime and migration role or host.
- `tooling/staging/synced-env.test.ts` writes a dotenv file like the one `infisical export` produces. It runs `settings:init` against the approved fake R2 bucket, publishes version 3 through `If-Match`, then repeats `settings:init`. The repeat reports `already_initialized` and leaves version 3 unchanged. The API then starts from the same file with only `PATH` and `SystemRoot` inherited, and bootstrap serves version 3. No output contained the database password, the R2 secret or the bucket endpoint.
- `pnpm knip`, `pnpm dup` (0 clones) and `pnpm deps:check` passed. The `pnpm check` stages passed with Vitest at `--maxWorkers=2`, because the script's four workers timed out at about 300 MB free. In the full run, 6 tests in 5 files hit their 5 s timeouts and passed when rerun alone. Two of them were the reworked `migrate.test.ts` cases, which now boot PGlite and were given the 30 s timeout their sibling tests use.

### Not verified

- `APP_PROFILE=local pnpm db:verify:pg` did not run. Docker Desktop was stopped and reported `Docker Desktop is unable to start`, and `wsl -l -v` hung. The two new evidence files are unexecuted. They cover two concurrent runners and two concurrent `db:migrate` processes applying each migration once, the lock timeout, the failed migration that stops the release `&&` step, and `slides_app` against `slides_migrator`. Run them on a disposable Postgres 18 before merging.
- The reviewed migrations grant table access to `slides_app` by name, so the runtime role name is fixed by migration SQL rather than config. Renaming it needs a new additive migration.

### Remaining for staging

- Run the lock, failure and runtime-role checks against isolated Neon. Use the direct endpoint as the migration role and the pooled endpoint as the runtime role. Confirm in the Neon console that `APP_DATABASE_TARGET` is the pooled host. Record the sanitized role, version and outcome lines.
- Run `settings:init` against the real settings bucket, repeat it after a newer publication and confirm the copy is preserved. This includes ticket 19's 412 checks above.
- Start the staging API from the Infisical-synced file with no Infisical session.

On 2026-12-27, `stage` at `7e67f18` was merged into `t3/serialize-migrations`, bringing in WS-0, tickets 12, 14, 16 and 17, and WS-4. Ticket 19 was already merged, and this ticket depends on nothing new from it. Its 412 checks still need the real settings bucket. No box is ticked. Every clause of the first box passed on a disposable Postgres 18, but the same checks must still run against isolated Neon, as listed under "Remaining for staging" above.

- **Lock settings owner.** Under [ADR 0011](../../../docs/adr/0011-config-contract-ownership.md), `@acme/config` owns `migrationLockKey`, `migrationLockTimeoutMs` and `migrationLockRetryMs`. Their bounds are in `limitsBounds`, their defaults in `limits.json`, and they reach the runner through the new `limitsFor("migrationLock", ...)` consumer. `@acme/db` reads the three `MIGRATION_LOCK_*` variables through `limitEnvName` and `parseLimitsEnv`. Hosted profiles must still set all three. An out-of-range value now reports its bounds, for example `Invalid MIGRATION_LOCK_TIMEOUT_MS. Supply an integer from 1 to 600000.` The staging inventory's migration target carries the three defaults, so the migration parser accepts that target.
- **Merge fixes.** `tooling/staging/synced-env.test.ts` now passes WS-4's R2 budgets. It also gives the API child the `RENDER_GIT_COMMIT` that Render supplies, because ticket 14 made a release identity mandatory in hosted profiles.

### Verified on Postgres 18

`APP_PROFILE=local pnpm db:verify:pg` ran against a throwaway `postgres:18` container (PostgreSQL 18.7) initialized from `tooling/db/init-db.sql`, and the container was removed afterwards. It passed 9 of 9 tests, twice in a row on the same database:

- two concurrent runners apply each migration exactly once
- two concurrent CLI runs share the work and each reports its role and versions
- a runner that waits past the lock timeout applies nothing
- a failed migration exits non-zero, stops the dependent release step and keeps the ledger consistent
- the pooled runtime role is restricted and the migration role is not
- the four existing tenant-boundary tests

After those runs, the sanitized outcome lines were:

```json
{"command":"migrate","role":"slides_migrator","outcome":"migrated","applied":[],"skipped":5}
{"command":"runtime-role","role":"slides_app","restricted":true,"attributes":{"superuser":false,"createRole":false,"createDb":false,"bypassRls":false,"replication":false},"ddl":"refused","ledger":"refused"}
```

On 2026-12-27, review rejected `af61247` because the lock wait slept on the wall clock and no routine test covered it. `runMigrations` now takes an injected clock with `now` and `sleep`, and the wait ends once another `retryMs` sleep would pass `timeoutMs`. `packages/db/tests/lib/migration-lock.test.ts` pins the attempt count, every sleep, the timeout, success when the lock frees at attempt k, and a wait that stays within budget when lock queries are slow. Mutants that ignore `timeoutMs`, ignore `retryMs`, or bound the wait by attempt count all fail it. Out-of-range `MIGRATION_LOCK_*` values now name their fields at the CLI. A failed lock release logs through the executor's logger. `limitKeysFor("migrationLock")` is the one owner of the lock key list.

On 2026-12-27, every box stays unticked. Box 1 waits for isolated Neon, because "direct migration role" means Neon's direct endpoint as opposed to its pooled one, and a local Postgres 18 server cannot show that.

On 2026-12-27, the review findings on `0982280` were fixed. The lock test's fake clock now starts at 10 000 ms, and every try and sleep is checked against that start. With the mutant `const deadline = lock.timeoutMs`, 4 of 5 tests fail. A new test runs the default clock with a 20 ms retry and checks that at least 19 ms of `performance.now()` time passes between tries. With a `sleep` that resolves at once, that test fails at 0.09 ms. Both tests pass again once the mutants are reverted. ADR 0011 now names the whole `@acme/db` package as the `@acme/config` exception, for its env parser and its published-settings store. `stage` at `e382bfc` was merged in, and WS-1's two `workspaceAccess` deadlines now use the `read(...)` form. `ValidationFailure` takes only `code` and `fields`, so the `MIGRATION_LOCK_*` parse failure still drops the original error.

The Postgres 18 evidence was not re-run for the elapsed-time loop. Docker Desktop is installed on this machine, but its engine was not running, and only 1.8 GB of 7.8 GB of memory was free while other agents were working, so the engine was not started. `pnpm db:verify:pg` failed all 9 tests with `connect ECONNREFUSED 127.0.0.1:5432`. The Postgres 18 run above still reflects the earlier try-count loop. Run it again on a machine with a Postgres 18 server before box 1 is ticked. No box is ticked.

On 2026-12-27, `APP_PROFILE=local pnpm db:verify:pg` ran on `stage` at `19aff02` against the disposable `postgres:18` container from `tooling/db/compose.yaml`, using the elapsed-time lock wait. All 9 tests passed:
- two concurrent runners apply each migration exactly once;
- two concurrent CLI runs share the work and report their role and versions;
- a runner that waits past the lock timeout applies nothing;
- a failed migration exits non-zero, stops the dependent release step and keeps the ledger consistent;
- the pooled runtime role is restricted and the migration role is not;
- the 4 tenant-boundary checks pass.

This replaces the earlier note that the rerun was owed. No box is ticked, because each still needs isolated Neon.
