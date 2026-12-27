# 22. Name the site Worker per environment, without the brand

Status: ready-for-agent

**What to build** — The site Worker's deploy name stops carrying the product brand as a literal and gets a name per environment, as the [config audit](../config-audit.md) asks in B3.

**Blocked by** — WS-6 of the config audit owns `apps/site/cloudflare.config.ts` and the ADR that chooses between `wrangler.jsonc` environments and `cf/config`. Land this inside WS-6 or after it.

- [x] `apps/site/cloudflare.config.ts` no longer sets `name: "lectern-site"`. The name comes from the deploy configuration, with separate staging and production names.
- [x] `apps/site/cloudflare.config.ts` and its comment are removed from the ignores of `brand-literal` in `config/ast-grep/rules/`, and `pnpm exec ast-grep scan` reports no brand literal in that file.
- [x] A test shows that the staging and production deploy names differ.

## Comments

On 2026-12-27, WS-7 added the `brand-literal` rule. It found `"lectern-site"` at `apps/site/cloudflare.config.ts:9`. The fix needs WS-6's deploy-config decision, so WS-7 did not make it. `brand-literal` ignores the file, with a comment that links here. A warning rule kept the hit visible at first, but AGENTS.md's definition of done allows no new warnings, so the WS-7 review removed it.

On 2026-12-27, WS-6 (branch `t3/deployment-config`) fixed it. [ADR 0012](../../../docs/adr/0012-cloudflare-deploy-config.md) makes the generated `wrangler.jsonc` the deploy configuration, and `cloudflare.config.ts` the site's build input only. `workerDeployment` in `@acme/config` gives each Worker its declared staging name. Every other environment takes that name with its environment segment replaced ([D-041](../decisions.md#d-041--workers-deploy-from-generated-wranglerjsonc-named-per-environment)). `loadSiteWorkerEnv` returns the site's name and compatibility date, and `cloudflare.config.ts` reads both from it.

- Box 1: `cloudflare.config.ts` sets `name: settings.worker.name` and `compatibilityDate: settings.worker.compatibilityDate`. A local build wrote `"name":"lectern-site-local"` to `dist/worker-project/.cloudflare/output/v1/workers/default/worker.config.json`. Staging is `lectern-site-staging`, matching `apps/site/wrangler.jsonc`, and production is `lectern-site-production`.
- Box 2: the ignore is gone from `brand-literal.yml`. After ticket 23 merged, the rule has no Tsx twin. `ast-grep scan` reports 0 findings. With `name: "lectern-site"` put back, it reports `error[brand-literal]` at `apps/site/cloudflare.config.ts:9:11`.
- Box 3: `packages/config/tests/lib/worker-deployment.test.ts` checks that every Worker's staging and production names differ, and that local, ci, staging and production are four distinct names. `apps/site/src/env.test.ts` builds a staging env and a production env and checks the two site Worker names.

Production names are derived until Phase 15 declares them. Nothing deploys the Workers yet. That belongs to tickets 14 and 15.

On 2026-12-27, the WS-6 review fixes set this ticket to `ready-for-agent`, because all three boxes are proven on the unmerged branch. The owner approved keeping `tests/fakes/workers-assets.ts`, the fake of Cloudflare's asset binding that the workspace Worker tests use. A workerd e2e for the workspace Worker belongs to tickets 14 and 15.
