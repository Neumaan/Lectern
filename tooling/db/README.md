# Local Postgres 18 workflow

This directory configures the disposable local Postgres 18 database used for Phase 3 migration and isolation checks. Routine development and CI never connect to hosted Neon.

## Prerequisites

- Docker Desktop (or another Docker engine) running locally.
- Development credentials only. `localDatabase` in `@acme/local-stack` owns the database name, port, roles and passwords, and `localDatabaseUrl` builds the local URLs that `@acme/db` falls back to. `compose.yaml` and `init-db.sql` cannot import it, so `compose.test.ts` fails when they drift from it. It is a separate export from `localStack`, which app bundles import, so no app bundle carries the passwords:
  - Migration role: `slides_migrator` (`MIGRATION_DATABASE_URL`)
  - Limited application role: `slides_app` (`APP_DATABASE_URL`)

## Commands

Run from the repository root:

```bash
pnpm db:up                          # start Postgres 18 on 127.0.0.1:5432 with roles from init-db.sql
pnpm db:squawk                      # lint migration SQL with Squawk
APP_PROFILE=local pnpm db:migrate   # apply reviewed additive migrations and local fixtures
APP_PROFILE=local pnpm db:reset     # drop and recreate schema app (local dev/test loopback targets only)
APP_PROFILE=local pnpm db:verify:runtime  # report what the pooled runtime role can do; exits 1 unless restricted
pnpm db:down                        # stop the local container
```

## Validated settings

`APP_PROFILE=local` enables the local loopback defaults inside `@acme/db`. Outside `local` (including `production`, the default), every setting must be provided explicitly:

- `APP_DATABASE_URL`
- `MIGRATION_DATABASE_URL`
- `DB_CONNECT_TIMEOUT_MS` (1–10000)
- `DB_IDLE_TIMEOUT_MS` (1–60000)
- `DB_STATEMENT_TIMEOUT_MS` (1–30000)
- `DB_MAX_CONNECTIONS` (1–20)
- `MIGRATION_LOCK_KEY` (1–2147483647), `MIGRATION_LOCK_TIMEOUT_MS` (1–600000) and `MIGRATION_LOCK_RETRY_MS` (10–10000), for `pnpm db:migrate` only

Invalid values fail fast with `VALIDATION_ERROR` and the setting name without printing credentials. The bounds come from `limitsBounds` in `@acme/config`.

## Real Postgres 18 evidence suite

With `pnpm db:up` running:

```bash
APP_PROFILE=local \
APP_DATABASE_URL="postgresql://slides_app:local-app-password@127.0.0.1:5432/slides_local" \
MIGRATION_DATABASE_URL="postgresql://slides_migrator:local-migrator-password@127.0.0.1:5432/slides_local" \
pnpm db:verify:pg
```

On Windows PowerShell:

```powershell
$env:APP_PROFILE = "local"
$env:APP_DATABASE_URL = "postgresql://slides_app:local-app-password@127.0.0.1:5432/slides_local"
$env:MIGRATION_DATABASE_URL = "postgresql://slides_migrator:local-migrator-password@127.0.0.1:5432/slides_local"
pnpm db:verify:pg
```
