# 22. Name the site Worker per environment, without the brand

Status: needs-triage

**What to build** — The site Worker's deploy name stops carrying the product brand as a literal and gets a name per environment, as the [config audit](../config-audit.md) asks in B3.

**Blocked by** — WS-6 of the config audit owns `apps/site/cloudflare.config.ts` and the ADR that chooses between `wrangler.jsonc` environments and `cf/config`. Land this inside WS-6 or after it.

- [ ] `apps/site/cloudflare.config.ts` no longer sets `name: "lectern-site"`. The name comes from the deploy configuration, with separate staging and production names.
- [ ] `apps/site/cloudflare.config.ts` and its comment are removed from the ignores of `brand-literal` and `brand-literal-tsx` in `config/ast-grep/rules/`, and `pnpm exec ast-grep scan` reports no brand literal in that file.
- [ ] A test shows that the staging and production deploy names differ.

## Comments

On 2026-12-27, WS-7 added the `brand-literal` rule. It found `"lectern-site"` at `apps/site/cloudflare.config.ts:9`. The fix needs WS-6's deploy-config decision, so WS-7 did not make it. `brand-literal` ignores the file, with a comment that links here. A warning rule kept the hit visible at first, but AGENTS.md's definition of done allows no new warnings, so the WS-7 review removed it.
