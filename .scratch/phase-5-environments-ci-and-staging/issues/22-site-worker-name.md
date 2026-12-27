# 22. Name the site Worker per environment, without the brand

Status: needs-triage

**What to build** — The site Worker's deploy name stops carrying the product brand as a literal and gets a name per environment, as the [config audit](../config-audit.md) asks in B3.

**Blocked by** — WS-6 of the config audit owns `apps/site/cloudflare.config.ts` and the ADR that chooses between `wrangler.jsonc` environments and `cf/config`. Land this inside WS-6 or after it.

- [ ] `apps/site/cloudflare.config.ts` no longer sets `name: "lectern-site"`. The name comes from the deploy configuration, with separate staging and production names.
- [ ] The `brand-literal-deploy-name` warning rule in `config/ast-grep/rules/` is deleted, and `apps/site/cloudflare.config.ts` is removed from the ignores of `brand-literal`, so `pnpm exec ast-grep scan` reports no brand literal in that file.
- [ ] A test shows that the staging and production deploy names differ.

## Comments

On 2026-12-27, WS-7 added the `brand-literal` rule. It found `"lectern-site"` at `apps/site/cloudflare.config.ts:9`. The fix needs WS-6's deploy-config decision, so WS-7 did not make it. The `brand-literal-deploy-name` rule reports the literal as a warning, so `ast-grep scan` shows it on every run without failing.
