# 12. Prepare isolated staging services

Status: ready-for-human

**What to build** — The operator can target staging independently of local and future production resources.

**Blocked by** — [02 Rehearse provider recovery](02-operator-recovery.md)

[Phase 5 · Environment and operator access](../spec.md#environment-and-operator-access) · [Decisions](../decisions.md)

- [ ] Obtain the owner’s base domain and approved development access. Apply human-reviewed deployment definitions for four staging hosts, Virginia Render and Neon, two private R2 buckets and scoped secrets. Keep production empty.
- [ ] Verify Clerk development separation, tester restrictions and callback origins, Sentry staging access and Upstash account access. Check separate runtime and migration credentials and bucket permissions.
- [ ] Verify secret synchronization and rotation without exposing values. Record nonsecret readiness results and costs requiring approval. Do not authorize paid changes.

## Comments

On 2026-12-26, the parts of this ticket that need no provider account were built. No box is ticked, because each box needs the owner's live accounts.

- **Inventory.** `packages/config/defaults/staging.json` declares every staging name. `parseStagingInventory` in `@acme/config` derives the four hosts, origins, both bucket endpoints, the pooled runtime and direct migration Neon targets and each target's variables. It derives them from the base domain, Cloudflare account, direct Neon host and database, and the Clerk development issuer and publishable key. The base domain is a required input. The repository holds no domain. Tests refuse production names, shared hosts, buckets or Workers, a non-Virginia region or Neon host, a pooled host given as the direct one, a production Clerk key or issuer, a key from another Clerk instance, and migration or tenant-object credentials on the API.
- **Definitions.** `render.yaml` declares one free Virginia web service with `/healthz` and manual deploys from `stage`. Declared constants are committed. Values derived from the domain or held in Infisical are `sync: false`. `apps/site/wrangler.jsonc` and `apps/web/wrangler.jsonc` define the staging Workers with no workers.dev or preview URLs. `tooling/staging/definitions.ts` generates all three and checks them for drift. Its `deploy-args` command adds the custom domains at deploy time. A test passes each target's variables through `loadApiEnv`, `loadSettingsBucketEnv`, `parseDatabaseEnv`, `loadSiteWorkerEnv` and `parseWebEnv`. No file landed in `infra/**`.
- **Secret sync.** `node tooling/staging/secret-sync.ts` defaults to a names-only dry run. `--apply` sets the synced Render variables and writes nothing while an API secret is missing. It reports stale secrets against the declared 90-day rotation window. Offline tests run it over the new approved fake in `tests/fakes/secret-providers.ts`.
- **Wizard.** `bash tooling/staging/provision-wizard.sh` walks the owner through Infisical, Cloudflare and R2, Neon roles, the Clerk development instance and callbacks, Render, and Sentry and Upstash access. It saves only nonsecret identifiers, outside the repository, and stops before each possible charge. [Operator flow](../../../docs/testing.md#staging-services)

### Not verified

- No provider call was made. The Infisical `GET /api/v3/secrets/raw` query and its `secretKey`, `secretValue` and `updatedAt` fields come from memory. Infisical's published reference did not document them, and only the fake has checked them. Verify them with the first live dry run. The Render env-var API and Blueprint fields were checked against Render's published docs.
- The site Worker builds through `cf` Build Output from `apps/site/cloudflare.config.ts`. The new `wrangler.jsonc` files are reviewed staging definitions that nothing deploys yet. Their compatibility date is tied to `cloudflare.config.ts` by a test. The deploy tool and the ADR that chooses between `wrangler.jsonc` and `cf/config` (config audit B2) belong to [ticket 14](14-manual-release.md). The workspace has no Worker entry, so `deploy-args workspace` refuses to run.
- The API does not read the tenant-object bucket. Only the operator exercise target receives its credentials.
- Whether Render's Blueprint form accepts empty `sync: false` values, the Clerk redirect screen, and R2's payment-method requirement are unverified UI details. The wizard says so where they appear.
- Owner tasks: run the wizard, approve or decline each cost it flags, run the dry sync and record the date and result of each stage here.

On 2026-12-26, a rate limit interrupted the first run. A second run finished it. It split `deriveTargets`, the fake's request handlers and the Infisical sign-in into smaller functions to meet complexity rules A1 and A3. It moved the unmodified wizard library into `tooling/staging/wizard-library.sh` to meet file-length rule A4, and the wizard stages did not change. It also fixed a typecheck error in `tests/fakes/secret-providers.test.ts`, where `UpstreamFailure.status` is optional. Each step of `pnpm check` passes, with Vitest limited to two workers for shared memory, and so do `pnpm knip`, `pnpm dup` and `pnpm deps:check`. Under load, six tests in untouched API, CI, database and UI files hit their timeouts. Each passed when its file ran on its own. No box is ticked, because each still needs the owner's live accounts.

On 2026-12-26, the review findings on this branch were fixed test-first. No box is ticked, because each still needs the owner's live accounts.

- **Infisical v4.** The sync reads `GET /api/v4/secrets` with `projectId`, `environment` and `secretPath`. The v3 raw route is deprecated. The fields come from the v4 OpenAPI schema on [List secrets](https://infisical.com/docs/api-reference/endpoints/secrets/list). This supersedes the earlier note that the fields came from memory. The fake serves only the v4 route and its documented fields.
- **Imports.** The v4 response has a top-level `imports` array, which `includeImports` includes by default. Imported secrets now count as present and are synced. A secret of the staging environment overrides an imported one. Two imports of one name stop the read with `AmbiguousImport`, because the reference does not say which one wins.
- **Rotation.** Infisical publishes no rotation time. The check uses `updatedAt`, which changes on any edit. Imported secrets have no `updatedAt`. The report now gives `rotation.basis`, `rotation.windowDays`, `rotation.stale` and `rotation.unknownAge`, and the [operator flow](../../../docs/testing.md#staging-services) states the limit.
- **Guest.** The share-link host is keyed `guest` in the declaration and inventory. The `share-staging` label and the `PUBLIC_SHARE_ORIGIN` and `SHARE_HOST` names are unchanged.
- **Declared values.** The wizard prints the Neon role names from `localResetPolicy` in `@acme/db` and the Google return path from `GOOGLE_SIGN_IN_CALLBACK_PATH`, through `tooling/staging/wizard-facts.ts`. `stagingApiConstants` and `stagingApiDerivedVariables` in `@acme/config` replace the two-inventory probe. `zodFieldList` is the one field-list helper.
- **For ticket 14.** `apps/web/wrangler.jsonc` names `main: worker.ts`, which does not exist. `deploy-args workspace` refuses to run until it does.
- **Not verified.** No provider call was made. The live v4 listing, including whether `updatedAt` changes on every edit, still needs the first live dry run.

On 2026-12-26, this branch was merged with `stage` at `slides@4500f64` and reconciled with the WS-0 config contract ([ADR 0011](../../../docs/adr/0011-config-contract-ownership.md)). Each setting now has one owner. No box is ticked, because each still needs the owner's live accounts.

- **Provider settings.** The Render and Infisical API base URLs, deadlines and attempt counts moved from `staging.json` to `providers.json`. The secret sync reads them through `parseProvidersEnv`, with HTTPS required. `providerDeadlineMs` is gone. The listing GETs now retry up to `maxAttempts` (3), where they used `safeFetch`'s default of 5. Sign-in and writes still make one attempt. A test fails if `staging.json` declares an endpoint, deadline or attempt count again.
- **Clerk key.** `decodeClerkPublishableKey` in `lib/clerk-key.ts` is the one decoder. `parseWebEnv` and the staging inventory both use it. It validates base64 with zod instead of catching an `atob` error. A test fails if another file in `packages/config/lib` calls `atob`.
- **Origins.** The inventory's surface keys are typed from `localOrigins` (`site`, `guest`, `workspace`, `api`). A test fails if the inventory, `hostLabels` and `localOrigins` keys diverge. Hosted names stay derived in the inventory.
- **Generated files.** `render.yaml` and both `wrangler.jsonc` files are unchanged, and `node tooling/staging/definitions.ts check` reports no drift.

On 2026-12-26, ticket 14's release identity was wired through these definitions on branch `t3/manual-release-gate-smoke`. The API reads Render's `RENDER_GIT_COMMIT`, and `deploy-args` adds `--var RELEASE:<sha>` from the deploy job's `RELEASE_IDENTITY`. The generated files are unchanged. [Ticket 14](14-manual-release.md#2026-12-26--release-identity-supplied-through-the-staging-deploy-path)

On 2026-12-30, the wizard was corrected and extended before its first live run. No box is ticked, because the owner has not run it.

- **Runtime role.** The wizard asked for `slides_app` on Neon's Roles page. Neon makes those roles members of [`neon_superuser`](https://neon.com/docs/manage/roles), which includes `BYPASSRLS`. It now creates the role with SQL and stops unless a query shows that the role is restricted.
- **Operations tenant.** The suggested command made a version 4 UUID, and `tenantIdSchema` accepts only version 7. It now uses `crypto.randomUUIDv7()`.
- **Sentry.** `SENTRY_DSN` is a declared API secret, so the sync writes nothing without it. The wizard now collects it.
- **Checks on entry.** `tooling/staging/wizard-values.ts` checks each identifier with the inventory's own rules and asks again when one is refused.
- **GitHub.** New stages create the Workers deploy token, save the 14 variables that `release.yml` reads and list its 7 secrets for the protected `staging` environment. A test compares both lists with the workflow.
- **Not verified.** No provider call was made. The wizard was rehearsed with synthetic answers, a stand-in browser and a stand-in `gh`. Whether the Edit Cloudflare Workers token template may attach custom domains, and whether the Infisical plan allows a role limited to one environment, still need the live run.
