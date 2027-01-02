# Verification rules

The checks below are implementation and launch requirements. The [verified evidence](#verified-evidence) section records completed checks.

A behavior is complete only when it works in the real stack, has a test that fails without the change, and passes `pnpm check`, `pnpm knip`, `pnpm dup` and `pnpm deps:check` with no new warnings.

Tests assert specific values and side effects, not merely that something exists. They do not depend on order, wall-clock time, random values or the network. The data layer is tested against real Postgres. Third-party boundaries are mocked with the approved fakes; modules from this repository are not mocked.

## Phase 2 verification

Run the built workspace and Fastify with Postgres absent. Verify liveness, typed bootstrap, safe error recovery, request correlation and the generated internal OpenAPI. Use a local HTTP server for outbound transport tests and public module interfaces for Artifact and authorization contracts ahead of their product workflows. Use Storybook for shared control behavior and the real app shells for Authorship integration. [Phase 2 testing decisions](../.scratch/phase-2-shared-packages/spec.md#testing-decisions)

## Test environments and provider boundaries

Use an approved Clerk fake in `tests/fakes/` for offline automated checks. Use a separate development instance for manual local sign-in. Verify hosted deployments reject test authentication. In staging, exercise both email codes and Google, deny unapproved registration, and test an active session after removing its tester. Check that unauthorized requests for existing and nonexistent private destinations reveal neither workspace content nor which destinations exist. Inspect redirects, response bodies and initial HTML before browser scripts run.

For both known and unknown private workspace paths, verify that signed-out navigation lands on exactly `/sign-in` without a return URL. Complete each sign-in method and assert that the browser opens `/app`, including when a return URL was supplied. Compare signed-in requests for inaccessible and missing resources. Both must show the same generic 404 page. For private APIs, assert a generic 401 without a valid session and identical 404 error details for inaccessible and missing resources with a valid session. Test the separate operator probe policy independently.

### Manual local sign-in

Automated sign-in checks need no Clerk credentials. They run Clerk's browser client against the offline Frontend API fixture in `tests/fakes/clerk-frontend-api.ts`, which the local publishable key names, and verify sessions through the offline fixture in `tests/fakes/clerk.ts`.

To try sign-in by hand, use a Clerk development instance kept only for local work. Never use the staging instance or the owner's main account.

1. In that instance, enable email verification codes and Google, use Invite-only access and have the owner create a user for each approved tester. Use the workspace origin and the fixed `/sign-in/google` return path for the development instance's redirect configuration. For Google, use the account with the same verified address as the approved Clerk user.
2. Build the stack with the instance's publishable key: `VITE_CLERK_PUBLISHABLE_KEY=<pk_test_...> pnpm build:local`.
3. Start it with `AUTH_MODE=clerk` and the instance's `CLERK_ISSUER`, `CLERK_JWT_KEY` and `CLERK_SECRET_KEY` from your local secret store: `pnpm start`.
4. Open `http://workspace.localhost:5173/sign-in`. Check that an unapproved address is refused, a wrong code shows an error, a new code can be sent, and the correct code opens `/app`. In a fresh browser profile, follow Google sign-in and confirm it also opens `/app`. Try an unapproved Google account and a cancelled consent prompt and confirm that each returns to sign-in with retry available.
5. Refresh `/app` and confirm that the workspace stays open. Visit `/sign-in` again and confirm that it returns you to `/app`.

Record only the date and result. Keep the keys out of the repository and logs.

### Invite a staging tester

1. In the staging Clerk development instance, confirm **Invite-only** access and email verification codes are enabled. Email should be the only required sign-up field. Choose an approved tester's email address that has no account yet. [Clerk access restrictions](https://clerk.com/docs/guides/secure/restricting-access)
2. As the owner, use the staging instance's secret from the secret store to authorize `POST https://api.clerk.com/v1/invitations`. Set `email_address` to the tester's address, `redirect_url` to the staging workspace origin followed by `/sign-up`, and `notify` to `true`. Clerk emails the link. The Clerk Dashboard currently has no per-invitation redirect setting. [Clerk invitation API](https://clerk.com/docs/reference/backend/invitations/create-invitation) · [Custom redirect](https://clerk.com/docs/guides/users/inviting#with-a-redirect-url)
3. In a fresh browser profile, the tester opens the link from Clerk, reads the terms and privacy notice and selects **Accept invitation**. Confirm that `/app` opens and stays open on refresh. Clerk verifies the invited email through the ticket. [Clerk invitation flow](https://clerk.com/docs/guides/development/custom-flows/authentication/legacy/application-invitations)
4. Try the used link in another signed-out profile and confirm it creates no session. If Clerk sends the tester to ordinary sign-up after a link expires, ask the owner for a fresh invitation. Record the date and result only. Keep the invitation link, email address, API response and secret out of logs and evidence.

### Staff second factor

A staff member completes an authenticator-app code, or one of their Clerk backup codes, after the email code or Google. Customers are never asked to enroll, so the second factor stays optional at Clerk. [Phase 6 decisions](../.scratch/phase-6-accounts-and-access/decisions.md#round-1-decisions) Q4, Q10 · [Round 2](../.scratch/phase-6-accounts-and-access/decisions.md#round-2-decisions) Q25

1. In the Clerk Dashboard of the development instance, open the multi-factor settings and enable the authenticator application and backup codes. Never require multi-factor authentication for every user.
2. The staff member signs in to the instance's hosted account pages, opens **Security**, adds an authenticator application under two-step verification and scans its QR code. Lectern has no enrollment page.
3. Clerk shows the backup codes once. Store them offline with the [Phase 5 recovery codes](#phase-5-operator-access), in the private inventory and its offline copy, never in the repository, a ticket or a chat.
4. Sign in at `/sign-in` with each method. Confirm that a wrong authenticator code and a used backup code are refused, and that a correct code opens `/app`. Offline checks use `staffTester` and `secondFactorCodes` from `tests/fakes/clerk-second-factor.ts`.

### Account recovery in V1

Lectern has no passwords. If one sign-in method stops working (for example Google sign-in), the customer signs in with the other method on the same verified email address. Support does not move an account to a new email address in V1; a customer who loses access to their verified address cannot recover that account in V1. [Phase 6 decisions](../.scratch/phase-6-accounts-and-access/decisions.md#round-1-decisions) Q3

### Remove or reapprove a tester

1. In the dedicated Clerk development instance, open **Users**, find the tester by their approved email address, and choose **Ban**. Revoke any outstanding signup invitation for that tester. The ban ends active sessions and blocks both sign-in methods. Use Invite-only access to restrict new registration. [Clerk access restrictions](https://clerk.com/docs/guides/secure/restricting-access) · [Clerk user management](https://clerk.com/docs/guides/dashboard/user-profile)
2. Refresh `/app` in each browser that held a session and confirm it redirects to `/sign-in`. Replay the previous credential against the private API and confirm a generic 401. Try both sign-in methods again and confirm the tester stays signed out.
3. When the owner approves the tester again, choose **Unban** for the same user. Confirm a fresh sign-in works through each method and the old credentials still fail. Record the date and result only.

Run compatible data-layer checks on pull requests with PGlite. Run a container using the production Postgres version on nightly runs and pull requests that need compatibility checks. Keep routine CI and local database checks off hosted Neon compute. Run Neon-specific checks in isolated staging with test data. [Neon compute budget](../.scratch/phase-3-database-and-storage/decisions.md#neon-free-compute-budget)

Routine CI uses approved fakes at third-party boundaries. When a critical integration changes, verify its fake against a provider sandbox where one is available. When a provider sandbox is unavailable, verify the fake against the documented contract and record authenticated behavior that still needs live verification. Render is the available hosted environment. Live checks use approved development credentials and test data.

### Private tenant objects

Offline checks run the public `@acme/storage` contract over the R2 adapter against the bucket fixture in `tests/fakes/r2-bucket-server.ts`. The fixture accepts only an unexpired query signature from the credentials of the bucket it addresses, like a bucket-scoped R2 token. The signer is pinned to the published Signature Version 4 example. Tests use fixed keys and an injected clock to cover write, readback, replacement under a new key, signed URL expiry, the 24-hour processing copy, deletion, denied callers and the settings credentials. Run `pnpm exec vitest run packages/storage tests/fakes/r2-bucket-server.test.ts tooling/staging`.

To exercise staging, give the tenant-object bucket and the settings bucket separate R2 API tokens, each limited to its own bucket. Load both from the staging environment in Infisical. Never use production credentials.

1. Set `TENANT_OBJECTS_R2_ENDPOINT`, `TENANT_OBJECTS_R2_BUCKET`, `TENANT_OBJECTS_R2_ACCESS_KEY_ID` and `TENANT_OBJECTS_R2_SECRET_ACCESS_KEY`, and the matching `PUBLIC_SETTINGS_R2_*` values. The endpoint is the account's S3 endpoint, `https://<account-id>.r2.cloudflarestorage.com`. The exercise refuses to start when both bindings share a bucket or an access key.
2. Run `node tooling/staging/private-objects.ts`. Under a fresh synthetic Tenant, it writes and reads back an object through signed URLs. It then confirms that unsigned reads, reads signed with the settings token and expired signed reads are refused. Next, it replaces the object under a new key, confirms the old key no longer serves, and deletes the replacement.
3. Expect `"passed":true` and `"cleanedUp":true` with exit code 0. A failure names the failed step. The exercise deletes both synthetic keys after both success and failure, and reports `"cleanedUp":false` if any key remains. In that case, delete the objects under the reported `tenantId` prefix by hand.

A run makes at most 15 requests. Each request has a five-second deadline and is never retried. The report names only the synthetic Tenant and contains no signed URLs or credentials. Record only the date and result.

### Public settings copy

After a fresh checkout, run `APP_ENVIRONMENT=local pnpm settings:init` once before `pnpm dev` or `pnpm start`. It writes version 0 of the public settings copy to a file in the system temp folder, or to `PUBLIC_SETTINGS_COPY_FILE` when set. Until a copy exists, bootstrap returns the typed 503 while `/healthz` stays 200. A repeat logs `"status":"already_initialized"` and changes nothing.

Staging and production keep the copy as `public-settings.json` in the private settings bucket. The API and `pnpm settings:init` read it from `PUBLIC_SETTINGS_R2_ENDPOINT`, `PUBLIC_SETTINGS_R2_BUCKET`, `PUBLIC_SETTINGS_R2_ACCESS_KEY_ID` and `PUBLIC_SETTINGS_R2_SECRET_ACCESS_KEY`. These are separate from the tenant-object bucket's variables. Hosted environments refuse a file target. Initialization writes with `If-None-Match: *`, so running it twice cannot overwrite the copy. Delivery replaces the copy only with `If-Match` on the ETag it last read.

Offline checks run the same storage contract over the file adapter and over the R2 adapter against `tests/fakes/r2-bucket-server.ts`, which honors conditional writes and returns ETags as S3 does. Run `pnpm exec vitest run apps/api/src/public-copy-storage.test.ts apps/api/src/initialize-public-settings.test.ts`.

### Staging services

Every staging name comes from one declaration, `packages/config/defaults/staging.json`. It covers the host labels, Worker and Render names, the Virginia region, both private buckets, the Infisical scope and the secret names each target receives. `parseStagingInventory` in `@acme/config` derives every host, origin, bucket endpoint, database target and target variable from that declaration and six nonsecret inputs. The inputs are `STAGING_BASE_DOMAIN`, `CLOUDFLARE_ACCOUNT_ID`, `NEON_STAGING_HOST` (the direct host), `NEON_STAGING_DATABASE`, `CLERK_STAGING_ISSUER` and `CLERK_STAGING_PUBLISHABLE_KEY`. The repository contains no real domain. The inventory refuses production names, shared hosts or buckets, a Neon host outside Virginia, a pooled host given as the direct one, and a Clerk key or issuer that is not from the development instance. Errors name fields only.

The API runtime gets the pooled Neon target and the settings bucket. The migration target gets the direct Neon target. Only the operator's tenant-object exercise gets the tenant-object bucket. Production stays empty until Phase 15.

1. Run `bash tooling/staging/provision-wizard.sh` from the repository root. It walks the owner through Infisical, Cloudflare and R2, Neon roles, the Clerk development instance and callbacks, the Render Blueprint, Sentry and Upstash, the Cloudflare deploy token and the GitHub release settings. It checks each identifier against the staging inventory as the owner enters it. It creates the runtime role with SQL, because Neon gives roles made in its console `neon_superuser`. It stops before any step that could add a charge until the owner approves. It saves only the nonsecret inputs, outside the repository, in `~/.lectern-staging-inventory.env` or `STAGING_INVENTORY_FILE`. Secret values go straight from each dashboard into the Infisical staging environment.
2. `render.yaml` and the three `wrangler.jsonc` files (site, workspace and keep-awake) are generated. Run `node tooling/staging/definitions.ts write` after you change the declaration, and `node tooling/staging/definitions.ts check` to find drift. The definitions contain no host. `node tooling/staging/definitions.ts deploy-args site` prints the custom-domain, host-variable and `RELEASE` flags for a Worker deploy. It reads the deployed commit from `RELEASE_IDENTITY` and refuses to run without a full SHA. For the workspace it also prints `API_ORIGIN`. `apps/web/worker.ts` runs the workspace access check (`apps/web/workspace-guard.ts`, which the Vite servers also run) in front of the asset binding, and `deploy-args` refuses the workspace if that entry is missing, so the workspace assets are never served without the check. The Worker asks the binding for `index.html` and `sign-in.html` by name, so its definition sets `html_handling: "none"`. Each Worker's name and compatibility date come from `workerDeployment` in `@acme/config` ([ADR 0012](adr/0012-cloudflare-deploy-config.md)).
3. Load the inputs (`set -a; . ~/.lectern-staging-inventory.env; set +a`). Export `INFISICAL_CLIENT_ID`, `INFISICAL_CLIENT_SECRET` and `RENDER_API_KEY` from the password manager. Then run `node tooling/staging/secret-sync.ts`. The dry run writes nothing. It reads the staging environment through Infisical's `GET /api/v4/secrets`, including imported secrets. A secret of the staging environment overrides an imported one, and two imports of one name stop the run. It lists, by name only, each target's missing secrets, the rotation check, the Render variables it would set and any Render variable the Blueprint does not declare. It exits 1 on a missing or stale secret or a failed step. The Render and Infisical endpoints and call budgets come from `providers.json` in `@acme/config`. `RENDER_API_BASE_URL`, `INFISICAL_API_BASE_URL`, `RENDER_DEADLINE_MS`, `INFISICAL_MAX_ATTEMPTS` and the like override them, and the sync requires HTTPS endpoints.
   - The rotation check is weak. Infisical publishes no rotation time, so the check uses each secret's `updatedAt`. Any edit to a secret changes `updatedAt`, not only a new value. `rotation.stale` lists secrets not edited within `rotationDays`. A secret missing from that list may still hold an old value. `rotation.unknownAge` lists imported secrets, which Infisical returns without an update time. Check those in the environment that defines them. Confirm each rotation from the provider's own key or password history.
4. When the dry run reports no missing API secret, run `node tooling/staging/secret-sync.ts --apply`. It sets each synced Render variable from the inventory or Infisical, and refuses to write anything while an API secret is missing. Repeat the dry run after each rotation. The API reads only its own environment at startup, so an Infisical outage after a sync does not stop it.

Offline checks run the sync over the approved fake in `tests/fakes/secret-providers.ts`. They also pass each target's variables through the API, migration, site and workspace env parsers. Run `pnpm exec vitest run packages/config/tests/lib/staging-inventory.test.ts tooling/staging tests/fakes/secret-providers.test.ts`. The fake follows the published Infisical v4 list-secrets schema. The live listing, the Render Blueprint form and the deploy flags still need a live check. Record only the date and result of each stage.

#### Rotate a staging secret

Rotate a secret when the dry run lists it under `rotation.stale`, and at once when it may have leaked. Each rotation follows the same steps. Create the new value in the provider, replace it in the Infisical staging environment, run the dry run and then `--apply`, and redeploy the API from the Render dashboard. Then retire the old value in the provider and run the check below. Load each old value from the password manager into the shell without echoing it, and unset it afterwards. Record only the secret name, the date and the status code.

- **`CLERK_SECRET_KEY`.** In the Clerk development instance, open API keys and add a secret key. After the redeploy, delete the old key. Run `curl -sS -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $OLD_KEY" https://api.clerk.com/v1/users?limit=1` and expect `401`. Then sign in to the staging workspace and expect the workspace to open, which proves the API holds the new key.
- **`CLERK_JWT_KEY`.** This public key changes only when the Clerk instance's signing keys change. Copy the new PEM from API keys, under the JWT public key. Before the change, copy the `lectern_session` cookie from a signed-in staging tab, which stays valid for 8 hours. Afterwards, run `curl -sS -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $OLD_TOKEN" https://<staging-api-origin>/private/session` and expect `401`.
- **`CLERK_STAGING_PUBLISHABLE_KEY`.** This key is a nonsecret inventory input that the workspace build bakes in. It changes with the instance. Update the inventory file, then rebuild and redeploy the workspace Worker.
- **Clerk webhook signing secret.** This secret arrives with `POST /webhooks/clerk` ([ticket 16](../.scratch/phase-6-accounts-and-access/issues/16-sync-account-status.md)). In Clerk, open Webhooks, choose the staging endpoint and rotate its signing secret. Clerk keeps signing with the old secret for up to 24 hours. When that window ends, sign a sample `user.updated` body with the old secret in Svix's format, post it to the endpoint, and expect the API to refuse it with no new row in `app.webhook_events`. A replay from Clerk's message log does not test this, because Clerk signs it again with the new secret.
- **Upstash token.** This token arrives with the rate-limit adapter ([ticket 24](../.scratch/phase-6-accounts-and-access/issues/24-add-rate-limit-adapter.md)). In the Upstash console, reset the database's REST token. The reset invalidates the old token immediately, so apply and redeploy right away. Then run `curl -sS -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $OLD_TOKEN" <Upstash REST URL>/ping` and expect `401`. Check that the API logs no `RATE_LIMIT_UNAVAILABLE` warning after the redeploy.

- **`WORKSPACE_PROXY_SECRET`.** The workspace Worker sends this shared secret beside each visitor's address, and the API counts session requests against that address only when the secret matches. Generate a new random value of at least 32 characters and set it in Infisical, then on the Worker with `pnpm staging:wrangler secret put WORKSPACE_PROXY_SECRET --name <workspace Worker name>`. Sync and redeploy the API straight afterwards. While the two values differ, sign-in still works, but every visitor shares one session limit.

Logs never carry these values. `@acme/logger` removes the credential headers (`authorization`, `cookie`, `set-cookie`, `svix-signature`, `x-sentry-auth`, `x-webhook-signature`, `x-workspace-proxy-secret`) and the credential fields of settings and grants. `tests/e2e/bundle-secrets.e2e.ts` bundles the three Workers the way the deploy does and fails when any built workspace, site or Worker file names a server-only variable or holds a secret-shaped value. Only the Clerk publishable key and public origins may reach a bundle.

### Migrate staging and initialize settings

`pnpm db:migrate` takes a database-wide advisory lock on its single direct session before it reads the migration ledger. A second runner polls for the lock and holds no transaction open while it waits, so the first runner's `CREATE INDEX CONCURRENTLY` cannot deadlock against it. When the lock frees, the second runner finds every migration recorded and skips it. If the lock stays held past `MIGRATION_LOCK_TIMEOUT_MS`, the runner applies nothing and reports `lock_timeout`. A failed migration rolls back alone, and the migrations applied before it in the same run stay recorded. The command then prints one JSON line naming the session role, the migration versions and the outcome, and exits 1. It never prints a URL, host or credential.

`@acme/config` owns the lock key, wait and poll interval as the `migrationLockKey`, `migrationLockTimeoutMs` and `migrationLockRetryMs` limits, with their bounds in `limitsBounds` and their defaults in `packages/config/defaults/limits.json`. `@acme/db` reads them through `parseLimitsEnv` and hands the runner `limitsFor("migrationLock", ...)`. Local and CI runs fall back to the defaults. Staging and production must set `MIGRATION_LOCK_KEY`, `MIGRATION_LOCK_TIMEOUT_MS` and `MIGRATION_LOCK_RETRY_MS` explicitly, with the same key for every runner of one database. Advisory locks are scoped to one database, so only the runners of that database share the key, and runners of another database never wait on it. The staging inventory's migration target carries the defaults for all three. Hosted environments refuse a runtime URL that shares its role or host with the migration URL. The runtime uses the pooled endpoint and the runtime role. Migrations use the direct endpoint and the migration role, because a session lock does not survive a transaction-mode pooler.

Offline and Postgres 18 checks:

- `pnpm exec vitest run --maxWorkers=2 packages/db tooling/db tooling/staging/synced-env.test.ts` covers the lock on PGlite, failure recording, the sanitized report and the restricted-role inspection. It also exercises staging preparation from a synced env file. That check runs `pnpm settings:init` twice against the fake settings bucket with a newer published copy in between and confirms the copy is unchanged. It then starts the API from the same file with no Infisical variable in its environment. Starting the API from the synced file also needs `RELEASE_IDENTITY` or `RENDER_GIT_COMMIT`, which the file does not hold: Render sets `RENDER_GIT_COMMIT`, and the check passes it the same way.
- `pnpm db:verify:pg` starts a disposable Postgres 18 initialized from `tooling/db/init-db.sql`, runs one evidence file at a time against it and deletes it. It never touches the `pnpm db:up` database. It proves that two concurrent runners and two concurrent `db:migrate` processes apply each migration exactly once. A runner that outwaits the lock applies nothing. A failed migration exits 1, the `&&` step after it never runs, the ledger keeps the earlier versions and a rerun applies the rest. `slides_app` reports restricted and `slides_migrator` does not. Parallel credit holds never exceed the balance, and racing repeats of one grant, hold or settlement count once.

To bring up fresh staging, the operator runs these steps once. Later releases repeat steps 2, 3, 4 and 6. Step 5 is safe to repeat, but it belongs to fresh setup only. Ticket 12 must have prepared the isolated Neon project, both R2 buckets and the scoped Infisical staging environment.

1. In Neon, keep the runtime role named `slides_app`, because the reviewed migrations grant table access to that name. As the project owner, create schema `app` owned by the migration role. Grant the runtime role `CONNECT` on the database and `USAGE` on `app`. Then apply the default privileges from `tooling/db/init-db.sql` for tables and functions the migration role creates. Do not run that file's `CREATE ROLE` lines, which carry local passwords.
2. Export the staging environment from Infisical in dotenv format to a private file outside the repository, for example `infisical export --env=staging --format=dotenv`. It must hold `APP_ENVIRONMENT=staging`, the pooled `APP_DATABASE_URL` with `APP_DATABASE_TARGET` and the direct `MIGRATION_DATABASE_URL` with `MIGRATION_DATABASE_TARGET`. It also needs `DB_CONNECT_TIMEOUT_MS`, `DB_IDLE_TIMEOUT_MS`, `DB_STATEMENT_TIMEOUT_MS`, `DB_MAX_CONNECTIONS`, the three `MIGRATION_LOCK_*` values, `PRODUCT_SETTINGS_JSON` and the four `PUBLIC_SETTINGS_R2_*` values. Nothing after this step contacts Infisical.
3. Run `node --env-file=<synced file> tooling/db/cli.ts migrate`. Expect exit 0 and `"outcome":"migrated"` with the migration role, the applied versions and the skipped count. On `"outcome":"failed"` or `"lock_timeout"` the command exits 1. Stop the release and do not deploy. A failed migration names its version and SQLSTATE. Fix it with a new additive migration, because the checksum check refuses an edited one.
4. Run `node --env-file=<synced file> tooling/db/cli.ts runtime-role`. Expect exit 0 with `"restricted":true`, `"ddl":"refused"`, `"ledger":"refused"`, every role attribute `false` and the runtime role name. In the Neon console, confirm that `APP_DATABASE_TARGET` is the pooled host.
5. On fresh setup, run `node --env-file=<synced file> tooling/settings/cli.ts`, or select `initialize_settings` on the first staging release. Expect `"status":"initialized"`. A repeat reports `"status":"already_initialized"` and preserves the copy. For ticket 19, verify a second create and a stale-ETag replace each return 412 and preserve the copy.
6. Delete the synced file. Record only the date, revision, role names, migration versions and outcomes.

For the staging tenant isolation rehearsal, load the inventory and the pooled `APP_DATABASE_URL`, then run `APP_ENVIRONMENT=staging pnpm staging:tenant-proof`. It writes synthetic rows as two Tenants in a rolled-back transaction, checks read and write isolation on the webhook table, then commits read-only checks through the same one-connection pool. A passing run reports `ownRows: [1, 1]`, `foreignWrites: "refused"` and `committedRows: [0, 0]`. Record the outcome, revision and date outside the idle window.

### Staging keep-awake and idle Neon

A Cloudflare Worker in `apps/site/src/keep-awake/` keeps the staging API awake. Its `wrangler.jsonc` is generated like the other staging definitions. `workers.keepAwake` in `staging.json` declares the Worker name and the five-minute Cron Trigger. The file sets `APP_ENVIRONMENT=staging`. `@acme/config` owns every other setting under [ADR 0011](adr/0011-config-contract-ownership.md). The `keepAwake` entry in `providers.json` sets the ping deadline and one attempt. `limits.json` sets the Render allowance (`renderMonthlyInstanceHours`) and idle suspension (`renderIdleSuspendMinutes`). The generator copies those defaults into `KEEP_AWAKE_DEADLINE_MS`, `RENDER_MONTHLY_INSTANCE_HOURS` and `RENDER_IDLE_SUSPEND_MINUTES` as overrides. A Worker test fails if they differ from the defaults, and `definitions.ts check` fails if the file was edited by hand. Each run sends one `GET /healthz` with no credentials and no retry, and it never calls `/readyz`. A failed run throws a message such as `Keep-awake ping failed: upstream_error 5xx after 240 ms.`, and Cloudflare records it as that invocation's exception. The message names only the failure category, the status class and the duration. It never carries the target, headers or a response body. Configuration errors name the setting, never its value. A run also fails, after its ping, if the schedule no longer keeps the API awake within the Render budget. The five-minute ping keeps the API awake for 744 hours in a 31-day month against the 750-hour workspace allowance. Only the API counts against that allowance, so adding another always-on Render service to the workspace needs owner approval first. [Phase 5 decisions](../.scratch/phase-5-environments-ci-and-staging/decisions.md#round-2-decisions)

Offline checks dispatch the schedule through Workerd and verify one anonymous liveness call on a loopback server. Run `pnpm exec vitest run --maxWorkers=2 apps/site/src/keep-awake packages/config/tests/lib/keep-awake.test.ts`.

The definition contains no host. `node tooling/staging/definitions.ts deploy-args keepAwake` prints `--var KEEP_AWAKE_TARGET_ORIGIN:<API origin>`, taken from the staging inventory's API origin (`https://api-staging.<base domain>`). Pass it to every deploy of this Worker, from `apps/site/src/keep-awake/`. The keep-awake Worker reads no release identity, so this deploy needs no `RELEASE_IDENTITY` and sets no `RELEASE`. With `APP_ENVIRONMENT=staging` the Worker refuses a plain HTTP target, a path, a query or credentials.

#### Quiet-window capture

Run this after the staging release in [ticket 14](../.scratch/phase-5-environments-ci-and-staging/issues/14-manual-release.md), with the keep-awake Worker deployed and running.

1. Reserve the window. Pause staging deploys, migrations, smoke tests, k6, ZAP and manual readiness calls, and tell other testers. Do not open the Neon SQL editor or table views, because they start the compute.
2. Wait until the Neon console shows the staging compute as idle (suspended). Record that time in UTC as the start of the window.
3. Leave the window running for at least 30 minutes, which is at least six Cron runs. Afterwards, collect:
   - each run's outcome and any exception message from the Worker's Cron events or Workers Logs;
   - the matching `GET /healthz` 200 lines, with request IDs, from the Render API logs;
   - the Neon compute state for the whole window, plus the compute graph or compute-time figure. Both must show no activity after the start time.
4. If anything other than the pings reached staging during the window, discard it and start again at step 2.
5. Separately, wake Neon through staff readiness. Sign in as a **Staff member** with `ops:readiness` and a **Second factor**, and run the readiness check from the staff console (or call `GET https://<staging-api-origin>/readyz` with that session's bearer token). Expect `200` and `{"status":"ready"}`. Confirm that the Neon compute becomes active at that time, then returns to idle after its suspend delay.

Record in the ticket: the UTC window times, the run count with outcomes, any sanitized failure messages, the Neon state at the start and end, the readiness status code and the time compute started. Keep tokens, account IDs, request headers and dashboard links out of the record.

For monitoring, synchronize the staging `SENTRY_DSN` onto Render. The API reports HTTP 5xx responses with the status, build revision, environment and UUID request ID. It sends one event at a time, drops excess events and bounds the shutdown drain by the provider deadline. The offline ingest fixture exercises both a timeout and a 503. In staging, record the request ID and revision from one approved synthetic 5xx and check the matching Sentry event.

## Pull request checks

The **Source quality** workflow runs on every pull request into `stage` or `main`. Each job runs on Linux and checks out the pull request head commit rather than GitHub's merge commit. The jobs are listed below. [Phase 5 checks](../.scratch/phase-5-environments-ci-and-staging/spec.md#checks-and-promotion)

| Job                  | Runs                                                                                                                                                                                                                                                                                                                              |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Promotion branch     | For a pull request into `main`, rejects any head other than this repository's `stage` branch.                                                                                                                                                                                                                                     |
| Source quality       | Secret and advisory scans, workflow lint, formatting, lint, typecheck, quality rules, Knip, duplication, dependency rules and the generated OpenAPI artifact.                                                                                                                                                                     |
| Unit and data tests  | `pnpm test:quality`, including the PGlite data-layer tests and the ast-grep rule tests.                                                                                                                                                                                                                                           |
| Built browser smoke  | `pnpm test:e2e` with `APP_ENVIRONMENT=ci`: a local build of the site, the workspace and the API, the offline Clerk fixture, PGlite, the Astro Worker cache checks and the accessibility audit of every signed-in, sign-in and staff page.                                                                                                                                                             |
| Compatibility checks | Starts Postgres 18 and runs `pnpm db:squawk` and `pnpm db:verify:pg` when the pull request changes a database-sensitive file. Runs Schemathesis against a disposable local API when it changes the API. Otherwise it records why nothing was selected. See [compatibility and nightly checks](#compatibility-and-nightly-checks). |
| Required checks      | Passes only when every other job succeeded. A failure, cancellation or skip blocks it.                                                                                                                                                                                                                                            |

Every job except **Promotion branch** writes the tested revision to its job summary. It fails if the checked-out commit differs from the pull request head. It also runs `node tooling/ci/pr-checks.ts offline`, which fails if the job environment holds a provider setting (Clerk, Infisical, Cloudflare, Render, Neon, R2, Sentry, Brevo, PostHog, Langfuse, Upstash or Dodo), `AUTH_MODE`, `READINESS_TOKEN`, a hosted `APP_ENVIRONMENT` or any value that points at a `neon.tech` host. The failure message lists variable names only. The workflow grants `contents: read`, references no repository secrets and uses no deployment environment. `tooling/ci/pr-workflow.test.ts` enforces these properties.

The Vitest suite runs with no `APP_ENVIRONMENT`, as it does in the pre-push hook. Its configuration tests set their own environments, and Knip fails when `APP_ENVIRONMENT=ci` is set. A production-profile `pnpm build` needs hosted public origins, so pull requests build only with the local profile. Add Workers binding tests to the browser smoke as each binding lands.

The pre-push hook blocks pushes to `main`. `tooling/ci/push-scope.ts` then picks what to check:

- **Only Markdown** under `docs/`, `.scratch/` or the repository root, on a branch the remote already has: nothing.
- **A push to `stage`**: `pnpm check`, because CI runs on pull requests only.
- **Work it cannot compare**, such as a branch that is not checked out: `pnpm check`.
- **Any other branch**: `pnpm check:changed` against the closest commit already on the remote, `pnpm typecheck` and `pnpm deps:check`. It runs only the tests that import a changed file. A test that reads a migration, a hook, a workflow or the lockfile runs in CI, which runs every test on the pull request.

All but the first also run `pnpm knip` and `pnpm dup`.

### Compatibility and nightly checks

`node tooling/ci/pr-checks.ts select` compares the pull request head with its merge base and writes the selection and the reason for each file to the job summary. Markdown files never select a suite. The rules live in `tooling/ci/change-selection.ts`.

| Class               | Selects Postgres 18 when a change touches                                                                                         |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Migration           | `packages/db/migrations/` or the test fixture migrations                                                                          |
| Database code       | Any other file in `packages/db/`                                                                                                  |
| Test infrastructure | `tooling/db/`, the PGlite and stalled-Postgres fakes, the selection rules or a workflow                                           |
| Database dependency | A `package.json`, `pnpm-workspace.yaml` or `pnpm-lock.yaml` line that names `pg`, a `pg-*` package, Drizzle, PGlite or `@acme/db` |
| Configuration       | `packages/config/`, or source that reads a database URL or `DB_*` setting                                                         |
| Tenant isolation    | Source or SQL that mentions `tenant_id` or row-level security                                                                     |
| Persistence         | Source that imports `@acme/db`, judged by its old content when the file is deleted                                                |

An API change touches `apps/api/`, `packages/api-contract/`, `packages/config/`, `tooling/openapi/` or the reviewed baseline. For an API change, the job sets `api=true` and runs Schemathesis 4.36.5 against the built API, started on `127.0.0.1:3000` with `APP_PROFILE=local`. It never targets a hosted service.

The job installs Schemathesis into a virtual environment with `pip install --require-hashes --only-binary :all: -r tooling/openapi/schemathesis/requirements.txt`. That file pins all 28 packages by hash for Linux x86-64 and CPython 3.12. The run is bounded to 50 examples an operation, a five-second request timeout, deterministic generation and a 10-minute step timeout. It skips `^/internal/`, because the built API registers the operator routes only under the local operator harness. `apps/api/src/config-routes.test.ts` covers them.

Every check runs, `unsupported_method` included. Each `/rpc/workspace/*` path accepts only the method the workspace client sends, which is GET. Any other method gets 405 with `Allow: GET` before the procedure runs. A CORS preflight from the workspace origin still gets 204. `apps/api/src/rpc-routes.test.ts` covers this. [Ticket 20](../.scratch/phase-5-environments-ci-and-staging/issues/20-rpc-methods.md)

`tooling/ci/pr-workflow.test.ts` and `tooling/openapi/schemathesis/requirements.test.ts` fail if a workflow stops using the hash-locked install or the pinned version. To change the version, edit `requirements.in` and regenerate the lock from the repository root with `uv pip compile tooling/openapi/schemathesis/requirements.in --python-version 3.12 --python-platform x86_64-manylinux_2_28 --generate-hashes --no-build -o tooling/openapi/schemathesis/requirements.txt`. A new version needs owner approval.

#### Run Schemathesis locally

Use Python 3.11 or later. On Linux x86-64, install the committed lock:

```bash
python3 -m venv .venv-schemathesis
.venv-schemathesis/bin/pip install --require-hashes --only-binary :all: -r tooling/openapi/schemathesis/requirements.txt
```

The lock holds Linux wheels only. On Windows or macOS, resolve the same pin for your platform into a file outside the repository, then install that file the same way. For example, on Windows run `uv pip compile tooling/openapi/schemathesis/requirements.in --python-platform x86_64-pc-windows-msvc --generate-hashes --no-build -o <scratch>/requirements.txt`.

Then generate the contract, build and start the API, and run the CI command from a second terminal:

```bash
node tooling/openapi/generate-openapi.ts
pnpm --filter @acme/api build
APP_PROFILE=local HOST=127.0.0.1 PORT=3000 node apps/api/dist/index.mjs
schemathesis run packages/api-contract/dist/openapi-internal.json --url http://127.0.0.1:3000 \
  --exclude-path-regex '^/internal/' \
  --max-examples 50 --request-timeout 5 --generation-deterministic
```

In Git Bash, set `MSYS_NO_PATHCONV=1`, or Bash rewrites `'^/internal/'` into a Windows path and the exclusion matches nothing. Expect 7 of 12 operations tested and no failures. The two `/private/session` operations warn that they returned only 401, because the run has no session.

`tooling/openapi/baseline.test.ts` runs in every `pnpm check` and every pull request. It fails when the generated internal contract differs from [`docs/api/openapi-internal-baseline.json`](api/openapi-internal-baseline.json) and lists each added, removed or changed operation and component. Any change to the contract therefore needs a reviewed update of that file in the same pull request. The check reports differences. It does not grade whether they break clients.

The **Nightly checks** workflow runs at 20:30 UTC, which is 02:00 Asia/Kolkata as `tooling/ci/nightly-schedule.json` declares (a test fails if the cron and that file disagree), and on manual request from the Actions tab. Its plan job reads this workflow's earlier runs for the same commit with the read-only job token. A scheduled run skips only when an earlier scheduled or manual run of that commit completed successfully. Failed, cancelled, timed-out and unfinished runs leave the commit to run again. A manual run always runs. When the plan runs, the nightly starts Postgres 18 for `pnpm db:squawk` and `pnpm db:verify:pg`, compares the OpenAPI baseline, runs the same Schemathesis check against a disposable local API, and runs `pnpm test:e2e` and `pnpm test:ui` for the full browser regression, axe accessibility and Lighthouse. A missed or failed nightly is recovered by the next scheduled run or by running the workflow manually. The visual baselines in `tests/e2e/ui.e2e.ts-snapshots/` are Windows captures, so the visual comparisons fail on the Linux runner until reviewed Linux captures are committed beside them.

### GitHub Free enforcement limitation

The private repository uses GitHub Free, which has no rulesets or branch protection for private repositories. GitHub therefore shows the checks above but does not stop a merge when they fail or are still pending. It also cannot block a direct push to `main` from a client without the local hook. The project accepts this limitation for Phase 5. [Phase 5 decisions Q16–Q17](../.scratch/phase-5-environments-ci-and-staging/decisions.md#round-2-decisions)

Until a plan supports enforcement, the project owner checks these before merging any pull request:

1. **Required checks** passed, and its summary names the same commit as the pull request head.
2. For a promotion, the head is this repository's `stage` branch, **Promotion branch** passed, and the local evidence below is attached for that commit.
3. No check is pending, cancelled or skipped.

When enforcement becomes available, add a ruleset for `main` and `stage` that requires **Promotion branch**, **Source quality** and **Required checks**, has an empty bypass list, and blocks force pushes and deletion. [Branch and merge policy](../.scratch/phase-1-monorepo-and-quality-baseline/spec.md#branch-and-merge-policy)

### Promotion evidence

Hosted CI does not run mutation testing or diff coverage. Before opening the `stage` to `main` pull request, run `pnpm verify:local origin/main` on the exact `stage` commit. Attach the tested commit and base, full Stryker results, changed-file mutation results with any surviving mutants explained, and diff branch coverage. The owner checks that the attached commit matches the pull request head before merging.

`pnpm test:coverage` leaves out the four suites that run a real Astro build in-process: `apps/site/astro.config.test.mjs`, `RuntimeHead.test.mjs`, `content-loaders.test.mjs` and `guest-worker.test.mjs`. Astro's Vite runner re-executes the site config modules under their own file paths, and the V8 provider maps those runs with Vitest's source maps. That produced negative branch counts in `apps/site/src/env.ts` and three `@acme/config` modules, which the evidence schema rejects. The four suites still run in `pnpm check`. Their branches are counted through the unit tests that import the same modules.

## Staging release

An operator releases one `stage` commit to staging by hand. A successful build alone never qualifies a release.

### Release identity

Each surface sends the commit SHA it was built from in the `x-release-identity` response header. The API, the Astro site and guest Worker, and the workspace read it from `RELEASE_IDENTITY`, and the API on Render from `RENDER_GIT_COMMIT`, through `parseReleaseIdentity` in `@acme/config`. Staging and production builds refuse to start or build without a full lowercase 40- or 64-character SHA. Local and CI builds may omit it, in which case no header is sent. The API sets the header in its request hook, so `/healthz` reports it without any storage, auth or database work.

No definition, inventory target or synced secret holds the identity, because it changes with every deploy.

- **API.** Render sets `RENDER_GIT_COMMIT` to the deployed commit at build time and run time ([Render default environment variables](https://render.com/docs/environment-variables)). The API reads it when `RELEASE_IDENTITY` is absent. If both are set and differ, the API refuses to start, so a `RELEASE_IDENTITY` saved on the service cannot outlive the next deploy. Deploy the candidate by its commit, not the branch head.
- **Site and workspace Workers.** The deploy job sets `RELEASE_IDENTITY` to the candidate SHA for both the build and `deploy-args`. The build reads it through `loadSiteWorkerEnv` and `vite.config.ts`, and `deploy-args` passes it as the Worker's `RELEASE` variable.

### Operator flow

1. Choose a `stage` commit whose required checks passed. Use its full SHA, not a branch name or short ID.
2. In GitHub Actions, run **Staging release** from `stage` and enter the SHA as `candidate`. The workflow runs only on `workflow_dispatch`. Runs are serialized and never cancel each other, so migrations cannot overlap.
3. **Release gate** refuses the candidate if any of these is true: the SHA is not a full commit ID, the run was not started by hand, the SHA is not on `stage`'s first-parent history (a commit merged in from a side branch is refused, because check runs attach only to the commits `stage` itself records), or the latest run of a check named in `RELEASE_REQUIRED_CHECKS` did not conclude `success` on that SHA. The gate needs `MIGRATION_RESULT` and stops with invalid settings without it. The gate before migrations passes `not-run`. A gate after migrations passes the migration job's result and refuses anything other than `success`, including `skipped` and `cancelled`. Each refusal carries a `reason` from `gateRefusalReasons` in `tooling/release/gate.ts` and a sentence for the job summary. Every release reason, verdict and finding category is kebab-case.
4. When the gate admits the candidate, it reads each surface's release identity and records the compatible predecessor. That is the release every surface serves now, provided it is an ancestor of the candidate on `stage` and its own required checks passed. The record is written to `RELEASE_PREDECESSOR_FILE` and to the job output `predecessor`. Its schema is defined once in `tooling/release/predecessor.ts`; read the file with `readReleasePredecessor`, which rejects any record that does not match. `"status":"available"` names `release`. `"status":"none"` gives a `reason`: `mixed-revisions`, `unidentified-surface`, `candidate-already-deployed`, `not-an-ancestor` or `unverified`. With no predecessor, a failed smoke stops promotion for review instead of rolling back.
5. After deployment, release smoke qualifies the candidate when every surface reports its SHA and passes the [staging host policy](../.scratch/phase-5-environments-ci-and-staging/spec.md#browser-and-api-behavior). That covers HTTPS, liveness and public bootstrap, private route isolation, sign-in redirects, operator-route absence, cache headers and indexing. The `smokeFindingSchema` in `tooling/release/smoke.ts` defines the typed findings.

The workflow reads these repository variables, which hold no secrets: `RELEASE_REQUIRED_CHECKS` (one check name per line), `RELEASE_API_ORIGIN`, `RELEASE_SITE_ORIGIN`, `RELEASE_GUEST_ORIGIN`, `RELEASE_WORKSPACE_ORIGIN`, `RELEASE_GUEST_PATH` (a two-segment guest content path) and `RELEASE_REQUEST_TIMEOUT_MS`, the deadline of each single-attempt probe of a Slides surface. The gate's GitHub reads use the process HTTP budget instead (`HTTP_DEADLINE_MS`, `HTTP_MAX_ATTEMPTS` and the backoff limits, with the `limits.json` defaults unless the job sets them), and retry within it because they are all GETs. The gate uses the job token with `checks: read` and `contents: read`.

The staging job checks out the admitted SHA, snapshots versions when a predecessor exists, migrates Neon, verifies the runtime role and reruns the gate before deployment. It builds both Workers from that checkout, tags them with the candidate SHA, deploys the keep-awake Worker and starts Render by exact commit ID. Final smoke and any recovery run in the same job. The `staging-release-evidence` artifact contains sanitized migration, deployment and rollback records.

To verify packaging with synthetic staging inventory, build the site and the workspace with `APP_ENVIRONMENT=staging` and `RELEASE_IDENTITY` set, then run `pnpm staging:deploy-workers --dry-run`. The site deploys the entry that its own build writes to `apps/site/dist`, so the dry run fails without that build. It uses the same generated definitions and deploy-time bindings as CI.

The [provisioning wizard](#staging-services) derives and saves all of these variables, and lists the secrets for the owner to add to the `staging` environment. Set `STAGING_BASE_DOMAIN` alongside the four origins. The gate checks them against the derived staging hosts. Give the staging job `CLOUDFLARE_ACCOUNT_ID`, `NEON_STAGING_HOST`, `NEON_STAGING_DATABASE`, `CLERK_STAGING_ISSUER`, `CLERK_STAGING_PUBLISHABLE_KEY` and `RENDER_SERVICE_ID` as nonsecret inputs. Scope `APP_DATABASE_URL`, `MIGRATION_DATABASE_URL`, `PRODUCT_SETTINGS_JSON`, the two `PUBLIC_SETTINGS_R2_*` credentials, `RENDER_API_KEY` and `CLOUDFLARE_API_TOKEN` to staging. The Render service uses its staging Blueprint with automatic deploys disabled.

To run the steps by hand, set the same variables plus `GITHUB_EVENT_NAME`, `GITHUB_REPOSITORY`, `GITHUB_API_URL` and `GITHUB_TOKEN`, then run `node tooling/release/cli.ts gate` or `node tooling/release/cli.ts smoke`. Exit code 0 continues the release, 1 stops it, and 2 means the settings are invalid. Offline checks run the gate against `tests/fakes/github-api.ts`, and run smoke against the real API, workspace guard and site headers on loopback servers. Run `pnpm exec vitest run tooling/release tests/fakes/github-api.test.ts`.

## Access and billing checks

### Verify a catalog change locally

`pnpm dev`, `pnpm start` and Playwright use a loopback Dodo server. It reads the default catalog once at startup. In the staff settings draft, use the pack key as its product ID or join the plan key and interval in months with a hyphen, such as `starter-12`. Leave the ID out to publish an offer that cannot be sold. Change the cents on a linked offer to see the rejection, then restore the configured amount and publish.

Outside the local stack the API reads `DODO_API_BASE_URL`, `DODO_DEADLINE_MS` and `DODO_MAX_ATTEMPTS` through the provider settings. The default endpoint is Dodo test mode. Only the API receives `DODO_API_KEY`. Without a key, a linked price change is refused as if Dodo could not be reached. Other settings can still be published.

One settings change reads its changed products side by side. `CATALOG_CHECK_MAX_PARALLEL` caps the reads that run at once, and `CATALOG_CHECK_DEADLINE_MS` ends them all. The deadline must stay below `SESSION_EXCHANGE_DEADLINE_MS`, the workspace server's wait for the API, so staff see the reason before the page gives up. A price that differs names its plan or pack. Any other failed read says that Dodo could not be reached and logs `Dodo request failed` with the error code and HTTP status. Neither publishes anything.

The fake in `tests/fakes/dodo.ts` follows Dodo's [product schema](https://docs.dodopayments.com/api-reference/products/get-products-1.md), [error codes](https://docs.dodopayments.com/api-reference/error-codes.md) and [idempotency rules](https://docs.dodopayments.com/api-reference/idempotency.md), read on 2026-12-30 at API version 1.128.19. `tests/fakes/dodo.test.ts` checks every field the schema marks as required. The schema documents only the `200` and `500` replies of a product read, so confirm these with a test-mode key in [ticket 01](../.scratch/phase-7-billing-and-credits/issues/01-prove-dodo-behavior.md):

- An unknown, malformed or other-mode product ID answers `404`. Lectern reads only a `404` as a price that differs.
- An archived product. The schema has no archived field, so Lectern cannot refuse one.
- `tax_inclusive` for a product saved without a tax choice. The schema allows `null`, which Lectern refuses.
- The spelling of the interval units. The schema lists `Month` and its descriptions say `month`.
- A monthly and a yearly product made in the dashboard have a `subscription_period` longer than one billing cycle. Lectern refuses one that would end before its first renewal.

### Buy a plan locally

`pnpm dev` and `pnpm start` begin with no plan linked to a product, so the billing page says that none is available yet. Publish a catalog with the product IDs above to show the buy buttons. The Playwright stack starts with every plan linked. The loopback server opens sessions but has no payment page, so a browser test answers for `https://test.checkout.dodopayments.com` itself. Without that, choosing a plan locally ends on a page that Dodo does not know.

`DODO_CHECKOUT_ORIGIN` names the only payment page the API passes on. Change it together with `DODO_API_BASE_URL` when moving to live mode, or every checkout is refused. `CHECKOUT_SESSION_MINUTES` sets how long a checkout stays open, from 15 to 1380 minutes. The upper bound keeps a retry inside the 24 hours that Dodo remembers a request.

`tests/fakes/dodo-checkout.ts` follows Dodo's [checkout](https://docs.dodopayments.com/api-reference/checkout-sessions/create.md) and [customer](https://docs.dodopayments.com/api-reference/customers/create-customer.md) pages, read the same day. The docs leave these open, so confirm them in [ticket 01](../.scratch/phase-7-billing-and-credits/issues/01-prove-dodo-behavior.md):

- What a second `POST /customers` with a known address answers. If Dodo returns the first customer, two accounts that share an address cannot both buy.
- That `billing_currency` holds a session to USD. Adaptive currency is a setting of the whole Dodo business and has no switch per session, so turn it off there.

### Email settings

`pnpm dev` and `pnpm start` also start a loopback Brevo server, so no Brevo account is needed. `tests/fakes/brevo.ts` can accept, refuse or leave a send unanswered, and keeps accepted messages in its `outbox`.

Outside the local stack the API reads `BREVO_API_BASE_URL` and `BREVO_DEADLINE_MS` through the provider settings. Only the API receives `BREVO_API_KEY`, and it refuses to start with that key but no `BREVO_SENDER_NAME` and `BREVO_SENDER_EMAIL`. Without a key, queued messages wait. `EMAIL_MAX_ATTEMPTS`, `EMAIL_BASE_RETRY_MS`, `EMAIL_MAX_RETRY_MS` and `EMAIL_CLAIM_MS` tune the retries. The defaults double the delay from one minute up to six hours and give up after 12 attempts, about 20 hours after the first.

### Account and payment scenarios

- Exercise the access rules at the API and database boundaries. Verify accounts cannot access each other's decks, uploads, exports, billing or credits. Verify valid view and comment grants, denied actions under view-only grants, and denial after revocation. Verify Postgres row-level security using the application role.
- Use fast-check and real Postgres to cover duplicate and out-of-order provider events and concurrent credit settlement. Assert the resulting entitlement, credit balance, reservation state and ledger entries.
- Complete an approved action with a saved result and a missing usage report. Verify settlement charges the approved estimate exactly once and closes the reservation automatically. Deliver a late usage report and verify the customer charge stays the same.
- Verify all tiers expose the same editing, template, brand kit, export and sharing features and enforce their configured allowances. Verify each annual price is below twelve monthly payments for the same tier and that annual subscriptions issue credits monthly.
- Publish a price, currency and allowance change mid-term. Verify the existing subscription retains its purchased terms, new purchases use the updated terms, and changes are disclosed before the existing subscription renews.
- Confirm a full payment reversal after some purchased credits have been spent. Assert that unused credits from that purchase are removed once through an audited entry, settled charges are preserved, valid purchases still grant access, and spent credits do not become customer debt.
- Buy a credit pack and advance across subscription renewal with a test clock. Verify its cutoff is based on its purchase date, stays fixed through renewal and appears before purchase and in the wallet.
- Run A2UI clarification, source research and outline review and verify the wallet remains unchanged. For generation, AI slide insertion, AI revisions and Ask Deck, verify the estimate is shown, the action waits for approval and the ledger records the reservation, confirmed charge and unused credits released.
- Run repo-wide Stryker and diff branch coverage locally, then attach the results to the pull request. [Quality gates](../.scratch/phase-1-monorepo-and-quality-baseline/decisions.md#consequences-3)

## Rollback rehearsal

The operator rehearses recovery on isolated staging. The executor restores a retained release through Cloudflare and Render, repeats smoke and writes sanitized evidence. `pnpm staging:rollback snapshot <file>` records pre-migration versions, `recover <file>` evaluates the served candidate against that snapshot, and `redeploy <rollback-evidence-file>` resumes after a successful rollback. Use the staging workflow's env settings for manual operation. [Ticket 17](../.scratch/phase-5-environments-ci-and-staging/issues/17-rollback.md)

### Schedule

Run the rehearsal outside the [ticket 16](../.scratch/phase-5-environments-ci-and-staging/issues/16-idle-and-monitoring.md) idle-compute window. Reading migration and settings versions wakes Neon, so a rehearsal inside the window invalidates that capture. Confirm no idle capture is running and none starts until the rehearsal ends. If the two overlap, repeat the idle capture.

### Inputs

- Two identifiable compatible releases: a predecessor that a manual release already qualified on every surface, and a candidate that descends from it on `stage` with passing required checks.
- The predecessor record that the ticket 14 release gate wrote when it admitted the candidate, read with `readReleasePredecessor` or `parseReleasePredecessor`. Its `status` is `available` and its `release` names the predecessor.
- The candidate's smoke report, read with `parseSmokeReport`.
- The applied migration names and the active published settings version recorded before the candidate's migrations ran.
- The rollback policy: `activationTimeoutMs`, `activationAttempts`, `smokeTimeoutMs` and `versionsTimeoutMs`. The executor refuses a policy outside `rollbackPolicySchema`.
- An `@acme/logger` instance, which receives each caught step failure by kind and never the provider's message, and a run ID generator. Each evidence file is named by its time and run ID, so reruns in the same millisecond keep separate files.

### Procedure

1. Select `rehearse_rollback` when dispatching the staging release. The workflow requires a compatible predecessor and clean candidate smoke. The rehearsal changes the cache header seen by one smoke probe of the candidate site's home response. It only changes that observation.
2. Expect `candidate-reverted`. Check that every surface reports the predecessor and that the restored state retains the applied migrations and settings version.
3. Expect `redeployed` after the workflow activates the retained candidate and runs clean smoke. Record the final deployment IDs, versions and matching release identities.
4. Run recovery once with a predecessor record whose `status` is `none`, and once with a smoke report holding an `unreachable` finding. Expect `missing-predecessor` and `ambiguous-failure`, and confirm neither run activated any provider. Offline tests cover a failed restore. Do not provoke one on staging.
5. Read every evidence file. It must hold only revisions, enum values, smoke finding categories, migration names and counts, with no hostnames, tokens, provider messages or account details. Record the date and each result in the ticket 17 comments.

Recovery reverts only when every smoke finding blames the release: `isolation`, `admin-route`, `redirect`, `cache`, `indexing`, `asset`, or `status` below 500. An `unreachable`, `https` or `identity` finding, or a `status` of 500 or more, makes the failure ambiguous, and promotion stops. The mapping is documented at `smokeOutcomeSchema` in `tooling/release/rollback.ts`. A revert stops at the first target that fails to activate, and the evidence lists the later targets as `skipped`.

A result of `restore-failed`, `versions-unavailable`, `version-regressed`, `unmatched-smoke`, `invalid-candidate` or `invalid-versions` stops the rehearsal. Keep the evidence file, leave promotion stopped and review the failure before retrying.

## Security incident response

These steps contain a security incident with the controls Phase 6 adds. They apply to staging now and to production once Phase 15 provisions it. The [compromised staff account rehearsal](#compromised-staff-account-rehearsal) runs them locally with the fakes. [Phase 6 incident response](../.scratch/phase-6-accounts-and-access/spec.md#incident-response) · [Round 1](../.scratch/phase-6-accounts-and-access/decisions.md#round-1-decisions) Q13

The project owner is the only incident owner and the only escalation point. Anyone who suspects an incident reports it to the project owner and takes no containment step alone. The owner decides each step, runs it or approves it, and closes the incident. Phase 15 sets response targets, routing and on-call, and replaces this rule. [Phase 5 Q38–Q39](../.scratch/phase-5-environments-ci-and-staging/decisions.md#round-2-decisions) · [Spec 28](../.scratch/phase-15-launch-readiness/spec.md#spec-28-capacity-monitoring-and-recovery)

| Incident                                | Procedure                                                                        |
| --------------------------------------- | -------------------------------------------------------------------------------- |
| Compromised customer session or account | [Contain a customer account](#contain-a-compromised-customer-session-or-account) |
| Compromised staff account               | [Contain a staff account](#contain-a-compromised-staff-account)                  |
| Leaked secret                           | [Rotate a leaked secret](#rotate-a-leaked-secret)                                |
| Suspected cross-tenant exposure         | [Investigate cross-tenant exposure](#investigate-suspected-cross-tenant-exposure) |
| Abuse or rate exhaustion                | [Lower a rate limit](#contain-abuse-or-rate-exhaustion)                          |
| Harmful shared artifact                 | [Disable a shared artifact](#disable-a-harmful-shared-artifact)                  |

### Open and record an incident

1. Note the UTC start time, the environment and the incident type from the table.
2. Keep a private incident log in the password manager or another private store outside the repository. The log may hold request IDs, internal user and tenant IDs, release identities and settings versions.
3. Copy the request IDs, the release identity, the sanitized Render log lines and the Sentry event IDs for the affected window into the log as soon as you can. Render and Sentry keep them for a limited time. Never delay containment to do it.
4. Pause staging releases, migrations and rehearsals until the incident closes, unless a step below asks for a redeploy.
5. Contain first. Investigate after the containment check passes.

Never put secrets, tokens, cookie values, provider identifiers, email addresses, customer content or personal names in the tracker, a commit, a log line or a chat message.

### Contain a compromised customer session or account

Use this when someone else holds a customer's session or controls their sign-in method. Revoking sessions ends access. Banning also blocks sign-in and disables the **Account**.

1. In the Clerk instance for the environment, open **Users** and find the user.
2. If only a session was taken, end every active session of the user from the user's page. If the email address or Google account itself is compromised, choose **Ban** instead, as [tester removal](#remove-or-reapprove-a-tester) describes. A ban ends every session and blocks both sign-in methods.
3. A ban sends `user.updated` to `POST /webhooks/clerk`. Confirm that `app.webhook_events` in the **Operations tenant** holds the event and that the account is `disabled`. Once Phase 13 wires the guest viewer, the account's share links show the unavailable state.
4. Confirm that the old session fails. If the leaked cookie value is available, read it into the shell without echoing it (`read -rs OLD_SESSION`). Run `curl -sS -o /dev/null -w '%{http_code} %{redirect_url}\n' -H "Cookie: lectern_session=$OLD_SESSION" https://<workspace-origin>/app`. Expect a redirect to exactly `/sign-in`. Then run `unset OLD_SESSION`.
5. Check the user's email addresses and linked methods in Clerk. Remove any address or method the customer did not add.
6. When the customer has control of their address again, choose **Unban**. The webhook sets the account back to `active`. Confirm that a fresh sign-in opens `/app` and the old cookie still fails.

A customer can end their own sessions with **Sign out of all devices** in `/app/settings/security`. It revokes every Clerk session of the user and clears the current cookie. There is no session list. [Round 2](../.scratch/phase-6-accounts-and-access/decisions.md#round-2-decisions) Q30

### Contain a compromised staff account

Use this when someone else may hold a **Staff member**'s session, sign-in method or **Second factor**. Revoke the **Staff permissions** first. A removed grant takes effect on the next request, and the grant CLI works without Clerk. [Round 2](../.scratch/phase-6-accounts-and-access/decisions.md#round-2-decisions) Q27

1. Export the environment's synced env file as in [Migrate staging and initialize settings](#migrate-staging-and-initialize-settings) step 2. The grant CLI uses the direct migration credentials and `OPERATIONS_TENANT_ID` from that file. On staging, supply the UUIDv7 as `STAGING_OPERATIONS_TENANT_ID` in the staging inventory so both the API and the migration runner use the same value.
2. Find the staff member's internal user ID in the owner's private staff record. In the read-only psql session described in step 7, run `SELECT permission FROM app.staff_grants WHERE user_id = '<internal user ID>';`.
3. Revoke each permission the user holds with `node --env-file=<synced file> tooling/db/staff-cli.ts revoke <internal user ID> <permission> "<reason>"`. The reason names the incident date and type only. Read the current grants again and confirm the user holds no permission.
4. In Clerk, end every session of the user. If the sign-in method or the authenticator app is compromised, ban the user instead. Staff sessions never renew and last at most `staffWorkspaceSessionLifetimeSeconds`, but do not wait for expiry.
5. Confirm that the old session fails. After step 3, a staff command sent with it gets the same 404 as a missing route, and `/admin/config` shows the generic 404. After step 4, the API answers the generic 401 and navigation redirects to `/sign-in`.
6. Read every `app.staff_grant_audit` row since the suspected start, in the read-only psql session of step 7. Every grant and revoke row must match a change the owner made. Treat any other row as a second compromised account and repeat steps 3 to 5 for it.
7. Review `app.config_audit` in the **Operations tenant** from the suspected start. Load the synced file into the shell (`set -a; . <synced file>; set +a`) and run `psql "$MIGRATION_DATABASE_URL"`. In psql, run `BEGIN READ ONLY;`, then `SET LOCAL app.tenant_id = '<operations tenant ID>';` with the value of `OPERATIONS_TENANT_ID`, then `SELECT action, actor_id, previous_version, resulting_version, source_version, reason, created_at FROM app.config_audit WHERE created_at >= '<UTC start>' ORDER BY created_at;`, then `ROLLBACK;`. Note every publish or rollback by the user's internal ID.
8. If the user changed settings, roll back to the last version before the suspected start. A Staff member with `config:history` reads the history and reviews the diff. A Staff member with `config:rollback` and a **Second factor** verified within `staffSecondFactorMaxAgeSeconds` rolls back from `/admin/config`, or with `POST /internal/config/rollback`. Give `sourceVersion`, the current `expectedVersion`, a new idempotency key and the reason. Check the rate limits and the sign-in copy in the diff, because a changed limit or message is easy to miss.
9. If the outcome is `pending_delivery`, a Staff member with `config:repair` runs `POST /internal/config/repair-delivery`. Confirm that bootstrap serves the restored version.
10. Before you grant anything back, secure the account. In Clerk, remove the compromised authenticator, have the staff member enroll a new one, and replace the Clerk backup codes in the offline store. Grant each required permission with `node --env-file=<synced file> tooling/db/staff-cli.ts grant <internal user ID> <permission> "<reason>"`.

If the compromised account is the owner's, there is no emergency bypass. The owner recovers with the offline Clerk backup codes, or grants permissions to a new account with the grant CLI and the direct database credentials. [Round 2](../.scratch/phase-6-accounts-and-access/decisions.md#round-2-decisions) Q29 · [Phase 5 operator access](#phase-5-operator-access)

### Rotate a leaked secret

Use this when a server secret may have left Infisical, Render or the password manager. Rotate it at the provider and in Infisical, run the secret sync, redeploy and confirm that the provider or the API refuses the old value. Routine rotation from the [secret sync's stale report](#staging-services) uses the same steps.

1. Create the new value at the provider. Paste it from the provider's dashboard straight into the Infisical environment. Keep the old value in the shell only for the final check.
2. Run the dry run of `node tooling/staging/secret-sync.ts` and confirm that no secret is missing. Then run `node tooling/staging/secret-sync.ts --apply`.
3. Redeploy the API at the commit it already serves, by exact commit ID. The API reads only its own environment at startup, so it keeps the old value until it restarts.
4. Retire the old value at the provider, as the secret's entry below says.
5. Run the old-value check for the secret. Read the old value into the shell without echoing it (`read -rs OLD_VALUE`) and run `unset OLD_VALUE` afterwards.
6. Run the dry run again and confirm that the secret no longer appears in `rotation.stale`. Record the date, the secret name and the result.

The Clerk publishable key and the public origins are not secrets. Rotating them is not incident containment.

#### Clerk secret key and JWT key

- **`CLERK_SECRET_KEY`.** Create a new secret key on the instance's **API keys** page and set it as `CLERK_SECRET_KEY` in Infisical. After the redeploy, delete the leaked key. Check: `curl -sS -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $OLD_VALUE" 'https://api.clerk.com/v1/users?limit=1'` prints `401`. The key controls users and sessions, so also end every session of each **Staff member**. Review the `user.updated` and `user.deleted` events in `app.webhook_events` for the window, and undo any ban, unban or added address that the owner did not make.
- **`CLERK_JWT_KEY`.** This is the instance's public verification key, so a copy of it cannot sign a session. No rotation is needed. Confirm that the value in Infisical matches the key on the instance's **API keys** page. A different value means someone changed it, which is a compromised staff account or a leaked Infisical credential.

#### Clerk webhook signing secret

Rotate the endpoint's signing secret on the instance's **Webhooks** page and set it as `CLERK_WEBHOOK_SIGNING_SECRET` in Infisical. Clerk's webhook provider, Svix, may sign deliveries with both secrets for a short overlap after a rotation. The API verifies only the secret it holds, so deliveries keep verifying across the redeploy.

Check: send a synthetic `user.updated` event signed with the old secret to `POST /webhooks/clerk` on the API. Expect the signature refusal, no new row in `app.webhook_events` and no account status change. Then retry any failed deliveries from the **Webhooks** page. The API ignores a replayed event.

#### Upstash token

Reset the REST token of the rate-limit database in the Upstash console and set it as `UPSTASH_REDIS_REST_TOKEN` in Infisical. The reset invalidates the old token at once. Until the redeploy finishes, each rate-limit call fails, and requests proceed with a `RATE_LIMIT_UNAVAILABLE` warning. Keep that gap short, and watch for abuse while it lasts.

Check: `curl -sS -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $OLD_VALUE" https://<upstash-rest-endpoint>/ping` prints `401`. After the redeploy, confirm that the API logs no new `RATE_LIMIT_UNAVAILABLE` warning.

#### Database URLs

Each URL carries one role's password. Reset the password of that role in the Neon console: the runtime role (`slides_app`) for `APP_DATABASE_URL`, or the migration role for `MIGRATION_DATABASE_URL`. Update the URL in Infisical. The API cannot open new connections until the redeploy finishes, so sync and redeploy straight after the reset.

- Check: `psql "$OLD_VALUE" -c 'SELECT 1'` fails with a password authentication error. Do not copy its output, which names the host, into the tracker.
- After the redeploy, run `node --env-file=<synced file> tooling/db/cli.ts runtime-role` and expect `"restricted":true`. A **Staff member** with `ops:readiness` runs the readiness check from the staff console and expects ready.
- A leaked migration URL gives direct write access to every table, including the staff grants. Compare `app.staff_grants` in the Operations tenant with the owner's own grant record, and compare the active settings version with the last audited publish or rollback. Then follow [cross-tenant exposure](#investigate-suspected-cross-tenant-exposure), because the role can read every tenant's rows.

### Investigate suspected cross-tenant exposure

Use this when an **Account** may have seen or changed another tenant's records. Phase 14 owns customer notice. [Spec 23](../.scratch/phase-14-privacy-support-and-analytics/spec.md#spec-23-data-privacy-retention-and-account-requests)

1. Preserve the request IDs, the release identity, the time window, the sanitized log lines and the Sentry event IDs in the private incident log. Copy no response body and no customer content.
2. If the exposure continues and a recent release introduced it, restore the compatible predecessor with the [rollback procedure](#rollback-rehearsal) and leave promotion stopped.
3. Reproduce under the application role (`slides_app`) with synthetic tenants. Never use a customer's session, records or content. Locally, start Postgres with `pnpm db:up`, run `pnpm db:migrate`, and write a Vitest test that makes the suspect request as one synthetic tenant and reads another's row. On staging, run `APP_ENVIRONMENT=staging pnpm staging:tenant-proof` and expect `ownRows: [1, 1]`, `foreignWrites: "refused"` and `committedRows: [0, 0]`.
4. If the reproduction shows the exposure, fix it with a regression test that fails on the old code. Record the affected internal tenant IDs in the private log only, for the Phase 14 notice.
5. If the reproduction fails, record the request IDs, the steps tried and the result, and keep the incident open until the owner closes it.

### Contain abuse or rate exhaustion

Use this when one subject floods a limited workflow or exhausts a shared budget. Lower the affected limit through configuration. The publish writes a `config_audit` row, which is the audit record of the change. [Rate limiting](../.scratch/phase-6-accounts-and-access/spec.md#rate-limiting)

1. Find the workflow from the 429 lines in the API log: session exchange and renewal, signed-in API requests, account writes or staff commands.
2. A **Staff member** with `config:publish` and a recent **Second factor** opens `/admin/config`, lowers that limit in the rate-limit settings, reviews the diff and publishes with a reason. The reason names the incident date and the workflow.
3. Confirm that requests past the new limit get 429 with `Retry-After`, and that `app.config_audit` holds the publish row with the reason.
4. If the API logs `RATE_LIMIT_UNAVAILABLE`, the limits are not enforced. Ban the abusing accounts in Clerk, as in [customer account containment](#contain-a-compromised-customer-session-or-account), and follow up on Upstash availability.
5. If the abuse is sign-up or code requests, Clerk applies its own limits. Restrict registration in the Clerk instance's access setting. Staging is already Invite-only.
6. When the abuse ends, publish the previous limit again, or roll back to the version before the change, with a reason.

### Disable a harmful shared artifact

Use this when a guest report or the owner finds harmful content behind a share link. [Shared artifact reports](../.scratch/phase-6-accounts-and-access/spec.md#shared-artifact-reports)

1. Record the report's receipt time and the share link in the private incident log. Look only at the content the guest could see. Do not open the owner's private decks.
2. Ban the artifact owner in Clerk. The `user.updated` webhook sets the **Account** to `disabled`, and `@acme/authz` then refuses every share grant of the account with the unavailable result. The ban also ends the owner's sessions.
3. Confirm that `app.webhook_events` holds the event. Once Phase 13 wires the guest viewer, confirm that the share link shows the unavailable state.
4. Once Phase 14 delivers the audited staff action that disables guest access to one artifact, use that action instead, and unban the owner if the rest of the account is not at fault. [Spec 24](../.scratch/phase-14-privacy-support-and-analytics/spec.md#spec-24-support-moderation-and-billing-corrections)
5. Only the project owner restores access after a review. Unban the owner, and confirm that the account is `active` and the link serves again. The account's data is kept throughout. [Round 1](../.scratch/phase-6-accounts-and-access/decisions.md#round-1-decisions) Q16

### Close an incident

1. Rerun the containment check of each step and confirm that it still passes.
2. Restore only what the incident disabled, and only after the owner approves.
3. Record in the tracker the date, the environment, the incident type, the steps taken and the result. Leave out everything the [record rules](#open-and-record-an-incident) exclude.
4. Open a ticket for every fix. If a step in this runbook was wrong or missing, correct it in the same change as the fix.
5. Resume the paused releases and rehearsals.

### Compromised staff account rehearsal

A local tabletop rehearsal works through the [staff account procedure](#contain-a-compromised-staff-account) end to end with the fakes. It needs [ticket 08](../.scratch/phase-6-accounts-and-access/issues/08-expire-and-sign-out.md) for session revocation in the Clerk fixture, [ticket 16](../.scratch/phase-6-accounts-and-access/issues/16-sync-account-status.md) for the webhook and [ticket 20](../.scratch/phase-6-accounts-and-access/issues/20-staff-config-commands.md) for staff configuration commands. Use only synthetic accounts, a disposable database and the fixtures in `tests/fakes/clerk.ts` and `tests/fakes/clerk-frontend-api.ts`. No Clerk credential is needed.

1. Start the offline stack that the staff end-to-end tests use. Sign in two fake staff accounts through the Clerk fixtures, one for the suspect and one for the responder.
2. Grant the suspect `config:history` and `config:publish`, and the responder `config:history` and `config:rollback`, with `tooling/db/staff-cli.ts grant` and a reason for each. Record the active settings version.
3. As the suspect, with a fresh **Second factor**, publish a synthetic change that raises one rate limit.
4. Run steps 2 and 3 of the staff procedure for the suspect. Confirm that the suspect's next staff command gets the 404, and confirm via SQL on `app.staff_grants` that no active permission remains for the suspect.
5. Revoke the suspect's sessions in the Clerk fixture. Replay the suspect's old session and confirm the generic 401 and the redirect to `/sign-in`.
6. Review the audit rows as in steps 6 and 7. `app.staff_grant_audit` (ordered by `changed_at`) must show each grant and revoke with its reason and no provider identifier. `app.config_audit` must show the suspect's publish under the suspect's internal user ID.
7. As the responder, roll back to the published version recorded in step 2 (`source_version > 0`) with a reason. Confirm the rollback row in `app.config_audit` and that `/rpc/workspace/bootstrap` serves the restored version.
8. Stop the stack and discard the database.

Record only the date and the result in the [ticket 29](../.scratch/phase-6-accounts-and-access/issues/29-incident-runbook.md) comments. Record `Passed` only if every check above held. Otherwise record `Blocked`, fix the runbook or the code, and rehearse again.

Last rehearsal: 2026-12-28 — Passed locally against PGlite, the real API, `tooling/db/staff-cli.ts` and the offline Clerk fixtures (no provider identifiers in `app.staff_grant_audit`, revoked staff command 404 matched missing route, revoked session replay returned 401, rollback restored settings version 1 as version 3 and `/rpc/workspace/bootstrap` returned 200).

## Phase 5 acceptance

Run the [Phase 5 gate](../.scratch/phase-5-environments-ci-and-staging/issues/18-phase-gate.md) on an approved, isolated staging deployment with synthetic data. Reserve a window outside the Neon idle observation and any rollback or deploy. Set `STAGING_BASE_DOMAIN` from the staging inventory and set `RELEASE_CANDIDATE` to the deployed full SHA. Run `pnpm staging:rehearsals`. It takes one anonymous GET per surface, checks the status and release identity, and prints the path to its temporary output directory. The guest request uses the synthetic unavailable link.

From that directory, run `k6 run --address= --no-usage-report load.js` with default k6 settings. The rehearsal uses two virtual users, 32 GETs total, a 45-second scenario limit, a three-second request deadline and no redirects. Every response must have the expected status and candidate identity. Record the counts, latency and outcome for the candidate. [k6 executor documentation](https://grafana.com/docs/k6/latest/using-k6/scenarios/executors/shared-iterations/)

With an up-to-date ZAP and its Automation Framework, Import/Export, Passive Scanner and Report Generation add-ons, run this from the scratch directory. Use the full path to the JAR from the ZAP installation and stop the process if it exceeds three minutes.

```sh
java -jar "<path-to-zap-jar>" -cmd -silent -dir "<scratch-directory>/zap-home" -autorun "<scratch-directory>/zap-passive.yaml"
```

The plan imports four responses without sending them again, waits up to one minute for passive processing and writes `zap-passive.json`. Confirm all four responses were imported and passive processing completed. Check the scanner version before running because the plan disables its network version check. Review the alerts and record their dispositions. Record the scope, limits and cleanup. Remove the scratch directory and temporary ZAP home after recording sanitized outcomes. Keep raw captures, reports, tokens and provider account details out of the tracker. [ZAP HAR import](https://www.zaproxy.org/docs/desktop/addons/import-export/automation/)

Run `pnpm verify:local <promotion-base-ref>` on a clean checkout of the candidate and attach the full Stryker and diff branch coverage evidence to the promotion PR. Record the resolved comparison base from that run. Give `pnpm staging:phase-gate <evidence.json>` a manifest with `environment` set to `staging`, the full `candidate` and `base`, and the following evidence. Omit pending entries and rerun affected checks after a revision change.

- `checks` maps `clean-setup`, `hosted-checks`, `staging-deployment`, `live-access`, `live-storage`, `idle-and-monitoring`, `rollback-safety`, `k6` and `zap-passive` to records with `candidate`, `result` (`passed` or `failed`) and `evidence` (a lowercase label pointing to the reviewed artifact or sanitized entry in ticket 18). Add `local-quality` with the same fields plus `base` from the local evidence log and reference the bundle containing both mutation and coverage results.
- `recovery` holds `date` (YYYY-MM-DD) and `result` (`passed`, `failed` or `waived`). The provisioning waiver does not satisfy the phase gate.
- `rollback` and `redeploy` hold the rollback executor's evidence objects. `smoke` holds `recordedAt` (UTC timestamp) and `report` (the release smoke result after redeployment).
- `review` records `deploymentIds` for the final `api` (Render), `site` and `workspace` (Cloudflare), `versions` (`appliedMigrations` and `settingsVersion`), `cleanup` (`passed` or `failed`) and the `unresolvedFindings` count. Include the provider observations in the reviewed evidence, with account details removed.

The gate prints a JSON verdict with exit code 0 for passed, 1 for incomplete and 2 for invalid input. Keep the verdict and link the reviewed evidence in ticket 18. Update the roadmap after a passing verdict.

## Public launch rehearsal

Use reviewable acceptance tests tied to the requirements. A separate hidden acceptance suite is deferred.

Use approved payment fixtures in development. Before opening public signup, run the customer workflow in staging. Sign up, complete a provider-approved test payment and verify the resulting entitlement and credits. Create and export a deck, then use its share link to view the deck and leave a comment as a guest. Rehearse reverting to the previous app release and restoring the staging database from a backup.

The first implementation milestone exercises the full paid path with A2UI intake, live generation, editing, sharing and every approved Slides export. Verify phone, tablet and desktop editing in addition to the guest viewer.

Run five guided first-deck sessions with representative users and real, non-sensitive presentation briefs. Ask each person to make a substantive edit and export or share a deck they would send. Record where participants get stuck, which steps require help, and what participants redo. Review the observed outcomes at launch review.

The approved rehearsal is recorded in [decision log §21](archive/research/early-grilling.md#21-saas-launch-checklist-questions) and [index round 5](archive/research/early-grilling.md#index-round-5-decisions).

### Launch browsers

Verify the full editing workflow, including publishing and downloads, on iPhone Safari, Android Chrome, and current desktop Chrome, Edge, Firefox and Safari. Advertise support after these checks pass.

### Recovery rehearsal

#### Phase 5 operator access

The project owner rehearses loss of the primary MFA device before staging provisioning. Run `bash tooling/staging/recovery-wizard.sh` for a guided version of these steps. It saves nothing and prints only the date and result. Use the provider accounts intended for staging and verify access through their normal sign-in flows. [Phase 5 decisions](../.scratch/phase-5-environments-ci-and-staging/decisions.md#round-1-decisions)

1. In the password manager, confirm the private inventory covers GitHub, Cloudflare, Render, Neon and Infisical. Confirm the stored backup methods and offline copies of recovery codes, including the Clerk staff backup codes, are accessible without the primary MFA device.
2. Set the primary MFA device aside and open a fresh browser profile without existing sessions or saved sign-ins. In that profile, open the recovery mailbox and confirm it can receive a test message. Its address and access path must work independently of the Lectern domain and the unavailable device.
3. Sign in to each provider in the fresh profile and complete the backup MFA step. For a federated login, complete backup MFA at the identity provider and verify that the provider grants access. Confirm access to the intended GitHub repository, Cloudflare account, Render workspace, Neon organization and Infisical organization or project with the role needed for staging. Opening a dashboard with an existing session or using an automation token does not count.
4. Sign out of the rehearsal sessions. If you used a one-time code, update the private inventory and confirm usable codes remain in both the password manager and offline copy. Keep the primary sign-in method available for normal use.
5. Record only the rehearsal date and overall result in the ticket. Record `Passed` only if the mailbox, private inventory, backups and all five provider checks succeed. Otherwise record `Blocked` and keep remediation details private. Leave staging provisioning blocked until a full pass is recorded. Route any additional cost or plan change to the project owner for approval before proceeding. [Recovery ticket](../.scratch/phase-5-environments-ci-and-staging/issues/02-operator-recovery.md)

Follow each provider's sign-in prompts for the configured authentication method. See the account guidance for [GitHub](https://docs.github.com/en/authentication/securing-your-account-with-two-factor-authentication-2fa/recovering-your-account-if-you-lose-your-2fa-credentials), [Cloudflare](https://developers.cloudflare.com/fundamentals/user-profiles/2fa/), [Render](https://render.com/docs/login-settings) and [Neon](https://neon.com/docs/security/security-overview#secure-your-account-and-organization).

#### Launch data recovery

Restore a staging backup from before a verified payment, an outstanding credit hold, a share revocation and a deck deletion. Keep checkout and AI paused until payments and holds reconcile. Before reopening guest access, verify the revoked link and deleted deck remain inaccessible. Check that reconciliation preserves valid purchases and creates no duplicate grants or charges.

## Slides creation and editing checks

- Give the AI a brief with a missing detail and verify its A2UI question addresses that detail. Submit an answer and verify it appears in the final outline.
- Use a non-sensitive test fixture containing simulated private names and figures. Verify normal research omits those details, and a query that requires them reaches the search provider only after the owner approves the exact query.
- Give the AI a brief with multiple sources and public research. Verify that source processing, research and outlining stream progress before the first slide preview, and that writing and layout-check events reflect actual work after outline approval. Observe completed slides replacing pending skeletons. Reconnect and verify the current activity, job state and saved slides are restored.
- Select text and then an image. Verify the available tools change with selection type and Ask AI changes only the requested content. Apply one explicit change to several slides and undo it as a single revision.
- Use Ask AI to insert one slide at a chosen position. Verify it uses the deck's sources and visual style, adjacent slides keep their IDs and content, and one undo removes the insertion.
- Drag and resize an element and verify its visible position and size during the gesture. Release it, reload the deck, and verify the saved position and dimensions. Undo treats each completed gesture as one edit.
- Export a deck that uses a whole-slide image. Verify the result identifies that slide and that the other slides retain their supported editable content.
- Stop generation during a multi-slide deck and retry the unfinished slides. Verify the completed slides and settled credits remain consistent.
- Exercise both an AI provider outage and a reached spend limit. Verify new affected actions stop before any credit reservation, in-flight work follows the settlement rules, and editing, downloads and sharing still work for authorized users when their dependencies are healthy.
- Verify failed generation releases the full reservation if it incurred no provider costs and charges confirmed billable usage once. For a failed job with known provider cost and a missing usage amount, verify it charges the approved estimate once.
- Expire an owner's paid access. Verify they can view and delete existing decks and revoke guest access. Verify editing, owner downloads, exports, publishing updates and AI actions require an active entitlement. Verify the published link remains usable by a guest until revocation.
- Verify scripts catch clipping, missing assets and unintended overlaps. Test the initial deck languages across editing and exports before offering them.
- After the first subscription payment is confirmed, verify checkout opens creation with first-run guidance. Verify pending and unsuccessful payments stay on checkout return.
- Create two artifacts in the same chat. Open each from the library and verify it returns to that chat. Approve a deck outline, open a pending slide and verify its page ID stays stable after generation and a retry.
- Select a template and brand kit with conflicting locks. Verify the A2UI prompt shows the conflict before generation charges begin and starts writing only after the owner resolves it and approves generation.
- Publish a deck and verify the guest viewer shows every slide from the saved revision. With Live updates off, save an edit and verify it stays private until the owner publishes. With Live updates on, verify a successful save publishes the new revision after a short delay. Keep a guest viewer open and verify it refreshes without a reload in both modes. Turn Live updates off and verify subsequent saves stay private until publication.
- Report a shared artifact as a guest. Verify support receives the report and an authorized staff member's action disables guest access and records an audit entry. Verify the owner cannot restore staff-disabled access and authorized staff can.
- Open creation and leave before sending a message. Verify no chat appears. Submit a first brief and verify the chat can be reopened before generation. Archive a chat containing a deck, reopen the deck from the library and verify permanent chat deletion requires deleting its artifacts first.
- Duplicate a deck. Verify the duplicate opens in a new chat with the same saved editable content, new artifact and page IDs, and private sharing. Verify its revision history, comments and analytics are independent of the source.
- Remove a linked slide and publish the update. Verify the old URL opens the first available slide and shows an explanation. Verify comments on kept slides stay visible to permitted guests and comments on the removed slide appear in owner-only history.
- Disable a share link and verify guest access ends. Re-enable it and verify the existing URL works again. Check that the guest viewer and enabled guest downloads contain all published slides and their written citations while speaker notes, chat history, original uploads and structured citation details remain private.
- Use a comment link while signed out. Verify a guest can submit a comment after providing a display name. Verify the same action is denied under a view-only grant.
- Publish configuration changes midway through a job. Verify the job and a retry of its unfinished slides use the recorded version. Verify the next job uses the newly published version, including after a rollback.
- Advance the test clock across the 24-hour cleanup threshold. Verify temporary processing copies are deleted and private originals referenced by saved decks remain available to their owners.

## Verified evidence

### Phase 1 tooling

- On Windows with Node.js 26.15.0 and pnpm 12.29.0, the frozen install, `pnpm quality`, `pnpm knip`, and all 20 local Vitest tests passed. The V8 coverage run and the repository-wide Stryker dry run passed.
- Running the Git pre-push hook with simulated ref updates rejected `stage:main` and accepted `stage:stage`. A focused Stryker run for the push guard scored 94.12%. The full mutation execution was stopped after its initial test run.
- Later Windows and Linux runs recorded the three-app smoke and quality evidence, including Windows diff mutation and branch coverage. The closing pull request still needs evidence for its actual revision and base, owner review and hosted verification. [Local verification history](archive/research/wiki/phase-1-local-verification.md)
- On December 23, `90d3cda` plus the local build fixes passed all 17 built-stack browser tests on Windows and Linux WSL2. A fresh Linux checkout from the tracked files passed the frozen install and local build. Local builds select the local configuration profile, and the built API bundles the database driver it needs at startup.
- On Windows, `pnpm test:ui` passed all 31 checks (`2.1m`): Lighthouse performance, accessibility, best-practices, LCP, CLS, TBT and SEO budgets across `/`, `/help` and `/app`, plus 30 UI checks including 11 screenshot comparisons, keyboard navigation, axe and JavaScript transfer budgets. Hosted promotion checks await a configured remote. [Phase 1 gate](roadmap.md#phase-1-monorepo-and-quality-baseline)

### Phase 2 shared packages

- On Windows with Node.js `26.15.1` and pnpm `12.29.0`, `pnpm test:e2e` passed 17 tests with Postgres stopped. The built browser loaded the validated product name and artifact catalog from Fastify, exercised approved failure and recovery screens, and verified the shared Light and Dark tokens in both shells. Fastify liveness passed in the same run.
- `pnpm --filter @acme/ui storybook:test` passed all 8 Chromium tests in 3 story files. The stories exercise keyboard activation, focus restoration and shared controls, overlays and navigation. [Phase 2 spec](../.scratch/phase-2-shared-packages/spec.md#phase-2-shared-packages)
- `pnpm check` passed with 530 Vitest tests across 169 files, all 7 ast-grep suites, and a clean typecheck. Dependency checks and `pnpm dup` passed. Knip passed on Windows with `KNIP_DISABLE_RAW_TRANSFER=1`.

### Phase 3 database and storage

- On December 23, `APP_PROFILE=local pnpm db:verify:pg` passed all 4 tests again on `90d3cda` plus the local build fixes using Docker Postgres 18. `pnpm db:squawk` reported zero issues across 3 migrations.

- On Windows with Node.js `v26.15.1`, pnpm `12.29.0`, and Docker `29.10.1` running `postgres:18` (`slides-postgres-18`) on base revision `b9504fb`, `APP_PROFILE=local pnpm db:verify:pg` passed `4/4` tests:
  - Fresh migration install (`0001_app_schema.sql`, `0002_tenant_fixture.sql`, `0003_tenant_fixture_index.concurrent.sql`), rerun idempotency with row survival, concurrent index creation outside a transaction block, and database-generated UUIDv7 parsed by `@acme/ids`.
  - Limited application role (`slides_app`, `rolbypassrls = false`) read/write isolation, cross-tenant `INSERT`/`UPDATE`/`DELETE` denial, cross-tenant FK rejection, `app.schema_migrations` denial, and DDL/RLS-disable denial.
  - Missing-context `SELECT`/`INSERT`/`UPDATE`/`DELETE` denial and zero `app.tenant_id` carryover on reused pooled connections after both `COMMIT` and `ROLLBACK`.
  - Barrier-coordinated concurrent versioned updates asserting one winner matching the persisted row content (`version = 2`) and one `StaleWriteFailure`.
- `pnpm db:squawk` passed (`0` issues in 3 SQL migration files), `pnpm typecheck` passed (`0` errors with `skipLibCheck: false` and `exactOptionalPropertyTypes: true` via `.d.ts` patches for `@electric-sql/pglite@0.6.4` and `drizzle-orm@0.45.4`), `pnpm format:check`, `pnpm lint`, `pnpm deps:check`, `pnpm quality`, `pnpm dup`, `pnpm knip`, and `gitleaks` all passed (`0` errors/warnings/clones/leaks), and all Phase 3/API/fake Vitest tests passed.
- Deferred follow-on evidence stays assigned to Phase 4 (request replay/idempotency), Phase 5 (isolated Neon and live R2 staging smoke), Phase 10 (abandoned-upload recovery, temporary cleanup, upload quota enforcement), Phase 13 (failed publication and live guest revocation), and Phases 14–15 (retention, backup/restore rehearsal, capacity budgets). [Phase 3 spec](../.scratch/phase-3-database-and-storage/spec.md#phase-3-database-and-storage)

### Phase 4 API foundation and runtime configuration

- On Windows with Node.js `v26.15.1` and pnpm `12.29.0` on base commit `90d3cda` (committed on `stage`; transitive `domutils@3.2.2` overridden to `4.1.0` in `pnpm-workspace.yaml` so `osv-scanner` passes with 0 issues):
  - **Live Postgres 18 (`slides-postgres-18`, Docker `29.10.1`):** `APP_PROFILE=local pnpm db:verify:pg` passed `4/4` tests including all 5 migrations (`0001_app_schema.sql`, `0002_runtime_settings.sql`, `0002_tenant_fixture.sql`, `0003_tenant_fixture_index.concurrent.sql`, `0003_webhook_events.sql`), limited-role tenant isolation, missing-context denial with zero pooled carryover, and concurrent versioned update rejection.
  - **Generated HTTP & Schemathesis `4.36.5`:** Aligned `generateInternalOpenApiDocument()` in [openapi.ts](../packages/api-contract/lib/openapi.ts) with the live Fastify HTTP surface (`/rpc/workspace/*` wrapped in `{ json: ... }` plus `503 SERVICE_UNAVAILABLE`; `/internal/config/*` flat `ServiceErrorPayload` plus `202 pending_delivery` on `publish`/`rollback`/`repair-delivery`). An initial Schemathesis run caught 8 failures caused by Fastify parser/media-type errors (`FST_ERR_CTP_INVALID_JSON_BODY`, `FST_ERR_CTP_INVALID_MEDIA_TYPE`, `FST_ERR_ROUTE_MISSING_CONTENT_TYPE`) falling through to HTTP `500`; after mapping those to sanitized HTTP `400 VALIDATION_ERROR` in [error-handler.ts](../apps/api/src/error-handler.ts), `uvx schemathesis run` passed `10/10` operations (`Coverage` 10/10, `Fuzzing` 10/10, `3,738/3,738` generated test cases, `0` failures, `19.43s`, seed `120763365963926271094593247879578800664`).
  - **OpenAPI baseline & `oasdiff v1.46.0`:** Saved the aligned internal baseline at [openapi-phase-4-baseline.json](../.scratch/phase-4-api-foundation-and-runtime-configuration/openapi-phase-4-baseline.json) (compact JSON to satisfy the 300-line file length gate). `oasdiff breaking .scratch/phase-4-api-foundation-and-runtime-configuration/openapi-phase-4-baseline.json packages/api-contract/dist/openapi-internal.json --fail-on ERR --format text` initially flagged the 5 `/workspace/*` → `/rpc/workspace/*` renames and returned `No changes detected` (exit `0`) against the aligned baseline.
  - **Unit, contract, policy, and browser gates:** `pnpm check` (formatting, `oxlint --type-aware --deny-warnings`, `deps:check`, complexity, test policy, ast-grep scan + 7 rule suites, full Vitest suite, `tsc -b`), `pnpm knip`, `pnpm dup`, `pnpm db:squawk` (0 issues across 5 SQL migrations), and `pnpm test:e2e` (19/19 Playwright built-stack tests across all 4 targets under `APP_PROFILE=local`).
- **Two-axis code review fixes applied.** Fixed `executeRollback` unknown-commit-outcome hash mismatch (omitting `idempotencyKey` to match `rollbackConfigVersion`), typed `actorId` as `UserId` and validated `row.schema_version === SETTINGS_SCHEMA_VERSION`, added structured error logging in `createFilePublicSettingsStore.deliver`, moved `reply.hijack()` after cursor parsing in `event-stream-routes.ts`, updated `applyAuthorshipTheme` to preserve Starlight's manual theme switcher when `defaultMode === "system"`, updated `tooling/db/tenant-boundary.evidence.e2e.ts` for all 5 migrations, validated `webhook_events.payload` as `z.record(...)`, made `workspace-settings.e2e.ts` order-independent, and mapped Fastify `400`/`415` parser errors to sanitized `400 VALIDATION_ERROR`.
- **Webhook identity and later-phase handoffs.**
  - _Webhook proof scope:_ `app.webhook_events` keys deduplication on `(tenant_id, provider, event_id)` and rejects changed raw-byte SHA-256 hashes under the same key with `409 CONFLICT`. The local route (`/internal/webhooks/test`) is disabled unless `webhookHarness.enabled` is true. Each provider integration (starting with billing in Phase 7) owns its provider-specific signature scheme, event-ID scoping, and sandbox/live verification.
  - _Phase 5:_ hosted public-settings storage, staging smoke, and CI Postgres 18 / Schemathesis / `oasdiff` checks.
  - _Phase 6:_ verified Clerk/staff identity wired to `/internal/config/*` and deployed `/admin/config`.
  - _Phase 7:_ billing catalog and live Dodo webhook integration.
  - _Phase 11:_ real AI job retries using pinned settings versions and retention review.
  - _Phase 13:_ guest comments, event payloads, and stream retention.
  - _PR promotion:_ committed on `stage`. No git remote is configured on this checkout, so promoting `stage` → `main` via PR waits on configuring a remote. [Phase 4 spec](../.scratch/phase-4-api-foundation-and-runtime-configuration/spec.md#phase-4-api-foundation-and-runtime-configuration)

### Earlier verification

- SHA-256 deduplication: fourteen duplicate files removed, no duplicate hash groups remaining.
- Converter call: HTML file with `to=pdf` returned HTTP 200 with `%PDF-1.4`, fonts and `/ToUnicode`; `to=md` returned HTTP 200.

Evidence: [D-014](../.scratch/phase-0-scope-and-readiness/decisions.md#d-014--exact-duplicates-removed-by-hash), [D-016](../.scratch/phase-13-exports-publishing-and-comments/decisions.md#d-016--converter-request-contract), `AGENTS.md`.

## Quality and operational risks

| Area                                | Required control or evidence                                                                                                                                | Owning specs  |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| Build and dependency integrity      | Frozen install, required repo checks, local full Stryker evidence, and approved provider fakes at external boundaries.                                      | 1, 16, 17     |
| Tenant and guest isolation          | Application-role RLS, API permissions, private sources and published snapshot separation, and guest revocation.                                             | 4, 14, 19, 22 |
| Financial correctness               | Verified provider events, concurrent settlement tests and exact ledger, reservation and entitlement assertions.                                             | 5, 6, 17      |
| Layout and output loss              | Visual and structural fixtures for clipping, charts, font fidelity, editable PPTX and offline HTML. Evidence from the supplied prototype assets is pending. | 8, 11, 12, 13 |
| Provider outage or ambiguous result | Bounded calls, restart and reconnect recovery, durable job state, and reconciliation before eligible retry.                                                 | 10, 20, 28    |
| Responsive and accessible editing   | Keyboard, touch, screen-reader and browser checks. Verify the initial deck languages across editing and exports before offering them.                       | 11–15, 29     |
| Accidental compute and spend        | Process-only liveness, isolated staging checks, no routine CI against hosted Neon, and usage and capacity monitoring.                                       | 17, 21, 28    |
| Privacy and abuse                   | 24-hour processing-copy cleanup, private referenced originals, prompt and output moderation, audit controls and guest reporting.                            | 22, 23, 24    |
