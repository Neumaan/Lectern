# 03. Refuse a catalog that disagrees with Dodo

Status: ready-for-agent

**What to build** — Publishing a price that Dodo would not charge is refused with a message that names the plan or pack.

**Blocked by** — [02 Publish plans, packs and credit rules as settings](02-publish-billing-catalog.md)

[Phase 7 · Catalog and settings](../spec.md#catalog-and-settings) · [Decisions](../decisions.md#configuration) Q2

- [ ] Create `@acme/billing` with the Dodo adapter over `@acme/http` and its deployment settings, and a fake Dodo server that serves products.
- [ ] Publishing and rollback read the product of each changed price and refuse a difference in price, currency, interval, tax setting or recurring type.
- [ ] When Dodo cannot be reached, a catalog change is refused and any other settings change still publishes.
- [ ] A price without a product ID publishes and is reported as not for sale.
- [ ] The local stack runs against the fake, so no Dodo account is needed.

## Comments
