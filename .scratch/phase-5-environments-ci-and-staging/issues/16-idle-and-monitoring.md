# 16. Prove idle Neon and observable failures

Status: ready-for-agent

**What to build** — The owner can keep the API awake, see failures and verify compute use without periodic database traffic.

**Blocked by** — [14 Deploy a checked revision across staging](14-manual-release.md)

[Phase 5 · Testing Decisions](../spec.md#testing-decisions) · [Decisions](../decisions.md)

- [ ] Enable the bounded five-minute Cloudflare trigger only against process liveness. Check failure logging and the API-only usage budget.
- [ ] Reserve a quiet window after suspension. Capture at least 30 minutes of ping results with Neon compute evidence, then separately demonstrate authorized readiness wakes Neon. Repeat if another test disturbed the window.
- [ ] Verify a sanitized Sentry event correlates to request and revision. Simulate telemetry unavailability and prove bounded behavior. Record graceful shutdown evidence.

## Comments

2026-12-26: Local half of the keep-awake and budget checks. No box is ticked, because each one needs live staging.

- The keep-awake Worker is in `apps/site/src/keep-awake/`, next to the site Worker, so that it reuses that app's `cf`, `@acme/http` and `@acme/config` dependencies and typecheck scope without a lockfile or tsconfig change. Its `wrangler.jsonc` sets the Cron Trigger (`*/5 * * * *`) and `APP_ENVIRONMENT=staging`. `KEEP_AWAKE_TARGET_ORIGIN` stays out of the file until ticket 12 names the staging host.
- 2026-12-26 review fix, for [ADR 0011](../../../docs/adr/0011-config-contract-ownership.md): `@acme/config` owns every keep-awake setting. The ping budget is the `keepAwake` entry in `providerBounds` and `providers.json` (`deadlineMs` 100–30000, default 10000; `maxAttempts` 1–1). `parseProvidersEnv` reads it from `KEEP_AWAKE_DEADLINE_MS` and `KEEP_AWAKE_MAX_ATTEMPTS`. The Render allowance and idle suspension are `renderMonthlyInstanceHours` (1–10000, default 750) and `renderIdleSuspendMinutes` (1–1440, default 15) in `limitsBounds` and `limits.json`, handed out by `limitsFor("renderBudget")` and read through `parseLimitsEnv`, so values like `1e4` are refused. The target goes through `readEndpoint`, so `isHosted` requires HTTPS in staging and production. `parseKeepAwakeEnv` also requires `APP_ENVIRONMENT` and refuses a target with a path. The `wrangler.jsonc` vars are overrides only, and a test pins them to the config defaults.
- Each run sends one `GET /healthz` with no `Authorization` header, taking `maxAttempts` and the deadline from config. A failure throws `Keep-awake ping failed: <category>[ <status class>] after <ms> ms.`, so Cloudflare records only that as the invocation's exception. Vitest runs the Worker's `scheduled` handler against `tests/fakes/local-http-server.ts`, covering success, a 503 whose body never reaches the message, a stalled API abandoned at a 100 ms timeout with one request, an unreachable API, invalid configuration that sends nothing, and the shipped `wrangler.jsonc`. Pointing the path at `/readyz`, removing `maxAttempts: 1` or skipping the budget check each fails a test.
- `assessRenderBudget` counts only the API. Kept awake, it runs 744 hours in a 31-day month against the 750-hour allowance, leaving 6 hours of headroom. An interval at or above the idle suspension, or an allowance below 744 hours, does not fit. When the Cron schedule does not fit, the Worker still pings and then fails the run with the numbers.
- Not run in local `workerd`. The repo has no direct `miniflare`, `wrangler` or `@cloudflare/vitest-pool-workers` dependency. `cf dev` delegates to an installed Wrangler, and `miniflare` is only a transitive dependency of `cf`. A workerd run needs one of these approved as a devDependency.
- Sentry is not wired. No Sentry SDK is a dependency, and `@sentry/node` needs approval before the sanitized event, request ID and release SHA correlation, and the bounded-buffer outage checks can be built.
- [Quiet-window runbook](../../../docs/testing.md#staging-keep-awake-and-idle-neon). Live staging still has to show the Worker deployed against the staging API, at least 30 minutes of pings with Neon idle, a separate readiness wake, a Sentry event and the shutdown evidence.
