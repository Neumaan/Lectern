# 01. Start the stack with isolated settings

Status: ready-for-agent

**What to build** — A developer can launch the same build safely in local, CI and staging modes and validate production inputs offline.

**Blocked by** — None (can start immediately)

[Phase 5 · Environment and operator access](../spec.md#environment-and-operator-access) · [Decisions](../decisions.md)

- [x] Start a frozen clean checkout and verify the built browser reads typed public settings with Postgres stopped.
- [x] Reject missing or mismatched inputs before serving traffic. Report field names without values and prove browser output contains no server secrets.
- [x] Exercise the four environment and profile combinations, including rejected hosted test authentication and operator harness settings. Document startup, reset and validation commands.

## Comments

Verified on Windows with Node.js 26.15.1 and pnpm 12.29.0. A fresh checkout of the candidate passed the frozen install and all 19 built-stack Playwright tests with `APP_ENVIRONMENT=local` and Postgres stopped. Configuration tests cover all four environments, redacted validation, browser build inputs, and rejected hosted development controls.

The first slice uses `APP_ENVIRONMENT=local|ci|staging|production`. Local selects the local profile. CI, staging and production select the production profile and reject an explicit conflicting `APP_PROFILE`. Hosted public URLs require HTTPS. Existing callers that supply only `APP_PROFILE` retain their current behavior. Vite accepts the selector at build time and exposes only the existing public URL constants.

### Run and validate

- From a clean checkout, run `pnpm install --frozen-lockfile`. Set `APP_ENVIRONMENT=local` and run `pnpm dev`, or `pnpm build:local` followed by `pnpm start`. Use `pnpm test:e2e` for the built workspace, site and API smoke with Postgres stopped.
- For database work, run `pnpm db:up` and `pnpm db:migrate` with the local environment. Run `pnpm db:reset` only to clear a disposable local database. Explicit local and CI database URLs must use loopback. For the CI Postgres suite, publish the disposable container port to loopback and provide explicit database URLs and pool limits.
- Hosted release configuration must explicitly select staging or production. Supply `APP_DATABASE_TARGET` and, for the migration command only, `MIGRATION_DATABASE_TARGET` from the destination environment's nonsecret deployment config. Each target is the expected hostname with any explicit port, followed by the database path. Keep targets independent of their respective secret URLs so a credential mix-up fails before connection. Only `sslmode` and `channel_binding` connection parameters are accepted with explicit environments.
- API startup rejects the fake auth mode, enabled operator harness and local settings files for hosted environments. Future auth and harness wiring must go through the validated boundary. Staging provider bindings and durable settings delivery belong to their own tickets.
- Use `pnpm exec vitest run packages/config/tests/lib/deployment-settings.test.ts packages/db/tests/lib/settings.test.ts apps/api/src/env.test.ts apps/web/vite.config.test.ts` for offline environment validation. This includes production configuration with synthetic inputs. No live provider resources are required.
