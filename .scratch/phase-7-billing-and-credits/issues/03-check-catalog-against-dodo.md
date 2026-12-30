# 03. Refuse a catalog that disagrees with Dodo

Status: done

**What to build** — Publishing a price that Dodo would not charge is refused with a message that names the plan or pack.

**Blocked by** — [02 Publish plans, packs and credit rules as settings](02-publish-billing-catalog.md)

[Phase 7 · Catalog and settings](../spec.md#catalog-and-settings) · [Decisions](../decisions.md#configuration) Q2

- [x] Create `@acme/billing` with the Dodo adapter over `@acme/http` and its deployment settings, and a fake Dodo server that serves products.
- [x] Publishing and rollback read the product of each changed price and refuse a difference in price, currency, interval, tax setting or recurring type.
- [x] When Dodo cannot be reached, a catalog change is refused and any other settings change still publishes.
- [x] A price without a product ID publishes and is reported as not for sale.
- [x] The local stack runs against the fake, so no Dodo account is needed.

## Comments

- 2026-12-30. Built on `integration/phase7-billing` and not in `stage` yet. Review fixes applied the same day.
  - Changed prices are read side by side, at most 10 at once and within 2 seconds in total. Both are deployment settings. A failed or late check publishes nothing.
  - Staff see either the plan or pack whose price differs, or that Dodo could not be reached. The API reports which offers are not for sale. An older staff page still gets the generic error and review it knows.
  - A subscription that Dodo would end before its first renewal is also refused. The spec does not list this case. Dodo's docs warn that a one-month period on a monthly plan ends it after one month.
  - The unit, API and staff console browser tests ran against the fake, which now follows Dodo's published product schema. No live Dodo account was used. [What a live check must confirm](../../../docs/testing.md#verify-a-catalog-change-locally)
