# Config contract gaps

On 2026-12-26, the owner pointed out that the repo did not follow section 4 of the project stack rules ("Whole-project config-driven and dynamic design", `finalstack.md`). As of `slides@5e316f6`, five of the ten modules that section lists did not exist: `site.ts`, `plans.ts`, `policies.ts`, `workflows.ts` and `providers.ts`. `render.yaml` and `wrangler.jsonc` were also missing. No phase spec had planned any of them.

On 2026-12-26, a read-only audit recorded 63 findings. 22 were changeable product behaviour in code, 17 were deployment or operational settings, and 24 were legitimate constants. No structural check caught the first group. Examples are the sign-in copy in `apps/web/src/sign-in-form.tsx`, `deadlineMs: 5000` and other per-call deadlines, and `maxAttempts = 3`. The `limits.json` keys were declared but unused, because `packages/http` and `packages/storage` repeated the same numbers. Local origins had three owners that disagreed. [Audit](../../../../.scratch/phase-5-environments-ci-and-staging/config-audit.md)

On 2026-12-26, the fix was planned in two stages. First comes the WS-0 contract branch in `packages/config`. Then come parallel branches WS-1 to WS-5 for web, site, API, server packages and the UI kit, followed by WS-7 guardrails. WS-6 (deployment files) overlaps ticket 12 and is reconciled with it. Server packages such as `@acme/http` receive budgets as injected inputs, so they do not depend on `@acme/config`.

On 2026-12-26, the WS-0 branch added the contract keys. Each setting now has one owner and one channel, either published settings or deployment env. `policies.ts` waits for Phase 6, `plans.ts` for Phase 7 and `workflows.ts` for Phase 11. [ADR 0011](../../../adr/0011-config-contract-ownership.md)

Related: [Phase 5 progress](phase-5-progress.md), [Agent tooling retro](agent-tooling-retro.md).

On 2026-12-26, a reviewer rejected WS-0 (`t3/config-contract-workstream` at `9f9be2e`) for three blocking defects:
- A reviewed publish could turn off both sign-in methods and then break `/public/features`.
- The OpenAPI baseline had drifted (7 operations).
- knip found three unused exports in `deployment-settings.ts`.

The branch was sent back for fixes. Otherwise, the reviewer confirmed that it adds `site.ts`, `providers.ts`, `limitsFor(...)`, `parseLimitsEnv` and `parseProvidersEnv`, with sign-in copy and features in config, and that the settings review fields are derived from the schema. ADR 0011 assigns `policies.ts` to Phase 6, `plans.ts` to Phase 7 and `workflows.ts` to Phase 11. No server package imports `@acme/config`.

On 2026-12-26, the WS-0 fixes were verified. They had six commits, the last being `f2ee466`. Feature overrides are now validated merged over the defaults, so review and publish refuse a candidate that turns off every sign-in method. The OpenAPI baseline was regenerated with only added fields, and knip passed. WS-0 was merged into `stage` at `slides@28ddf00`. WS-1 (web) and WS-4 (server packages) then started on their own branches. WS-2 (site), WS-3 (API) and WS-5 (UI kit) are queued until memory frees.

On 2026-12-27, a correction: the 2026-12-26 review note above says no server package imports `@acme/config`. That was wrong. `@acme/db` imports it on `stage`, because its settings module is the env parser for the `database` and `migrationLock` consumers. ADR 0011 now records this as the one exception. `@acme/http`, `@acme/storage` and `@acme/auth` still take their budgets as parameters. [ADR 0011](../../../adr/0011-config-contract-ownership.md)

On 2026-12-27, a second correction: the entry above names the wrong scope. Five `@acme/db` modules import `@acme/config`, not only the settings module. On `stage`, `lib/settings.ts` is the env parser for the `database` consumer, `lib/migrate.ts` and `lib/reset.ts` take the `Profile` type, and `lib/runtime-config.ts` and `lib/runtime-config-store.ts` validate published settings with `productSettingsSchema`, `SETTINGS_SCHEMA_VERSION` and `PublishedSettingsEnvelope`. The `migrationLock` consumer exists only on the ticket 13 branch (`t3/serialize-migrations`), not on `stage`. ADR 0011 now names the whole `@acme/db` package as the exception, for its env parser and its published-settings store. [ADR 0011](../../../adr/0011-config-contract-ownership.md)
