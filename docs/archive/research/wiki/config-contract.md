# Config contract gaps

On 2026-12-26, the owner pointed out that the repo did not follow section 4 of the project stack rules ("Whole-project config-driven and dynamic design", `finalstack.md`). As of `slides@5e316f6`, five of the ten modules that section lists did not exist: `site.ts`, `plans.ts`, `policies.ts`, `workflows.ts` and `providers.ts`. `render.yaml` and `wrangler.jsonc` were also missing. No phase spec had planned any of them.

On 2026-12-26, a read-only audit recorded 63 findings. 22 were changeable product behaviour in code, 17 were deployment or operational settings, and 24 were legitimate constants. No structural check caught the first group. Examples are the sign-in copy in `apps/web/src/sign-in-form.tsx`, `deadlineMs: 5000` and other per-call deadlines, and `maxAttempts = 3`. The `limits.json` keys were declared but unused, because `packages/http` and `packages/storage` repeated the same numbers. Local origins had three owners that disagreed. [Audit](../../../../.scratch/phase-5-environments-ci-and-staging/config-audit.md)

On 2026-12-26, the fix was planned in two stages. First comes the WS-0 contract branch in `packages/config`. Then come parallel branches WS-1 to WS-5 for web, site, API, server packages and the UI kit, followed by WS-7 guardrails. WS-6 (deployment files) overlaps ticket 12 and is reconciled with it. Server packages such as `@acme/http` receive budgets as injected inputs, so they do not depend on `@acme/config`.

On 2026-12-26, the WS-0 branch added the contract keys. Each setting now has one owner and one channel, either published settings or deployment env. `policies.ts` waits for Phase 6, `plans.ts` for Phase 7 and `workflows.ts` for Phase 11. [ADR 0011](../../../adr/0011-config-contract-ownership.md)

Related: [Phase 5 progress](phase-5-progress.md), [Agent tooling retro](agent-tooling-retro.md).
