# 02. Publish plans, packs and credit rules as settings

Status: ready-for-agent

**What to build** — The project owner can change every plan, price, pack and credit rule from the settings page without a deploy.

**Blocked by** — None — can start immediately

[Phase 7 · Catalog and settings](../spec.md#catalog-and-settings) · [Decisions](../decisions.md#configuration) Q1, Q3, Q29 · [Decisions](../decisions.md#credits) Q9, Q11, Q22

- [ ] Add the billing catalog and rules to `@acme/config` as one runtime setting with the starting values, bounds and default file from the spec.
- [ ] Refuse duplicate keys, fractional cents or credits, an annual price that is not below twelve monthly payments, a price below Dodo's minimum, and any kept action other than view, delete and revoke.
- [ ] Publishing and rolling back refuse to drop a plan or pack key that the active catalog has. Hiding it works.
- [ ] A published catalog replaces the default one as a whole and appears in the settings review as a changed field.
- [ ] No public projection contains product IDs, provider cost or margin. A test fails if one does.

## Comments
