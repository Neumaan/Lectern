# 02. Publish plans, packs and credit rules as settings

Status: done

**What to build** — The project owner can change every plan, price, pack and credit rule from the settings page without a deploy.

**Blocked by** — None

[Phase 7 · Catalog and settings](../spec.md#catalog-and-settings) · [Decisions](../decisions.md#configuration) Q1, Q3, Q29 · [Decisions](../decisions.md#credits) Q9, Q11, Q22

- [x] Add the billing catalog and rules to `@acme/config` as one runtime setting with the starting values, bounds and default file from the spec.
- [x] Refuse duplicate keys, fractional cents or credits, an annual price that is not below twelve monthly payments, a price below Dodo's minimum, and any kept action other than view, delete and revoke.
- [x] Publishing and rolling back refuse to drop a plan or pack key that the active catalog has. Hiding it works.
- [x] A published catalog replaces the default one as a whole and appears in the settings review as a changed field.
- [x] No public projection contains product IDs, provider cost or margin. A test fails if one does.

## Comments

- 2026-12-30. Merged into `stage` at `9b1e2a9`. The full push checks passed with 1,892 tests and 15 rule checks. All 14 staff console, workspace settings and bundle privacy browser tests passed. Scoped mutation runs left surviving mutants in the catalog and settings paths.
