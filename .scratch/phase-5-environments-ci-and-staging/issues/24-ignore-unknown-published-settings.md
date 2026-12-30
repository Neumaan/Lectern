# 24. Let pages ignore published settings they do not know

Status: ready-for-agent

**What to build** — A page built before a new label existed keeps showing the rest of the published copy when a newer API sends that label.

**Blocked by** — None. Finish it before the first staging release: until then no older page is running against a newer API.

[Phase 5 · Browser and API behavior](../spec.md#browser-and-api-behavior) · [Decisions](../decisions.md#d-038--the-site-builds-with-its-settings-snapshot-and-applies-published-settings-after-load) · [Ticket 21](21-site-runtime-copy.md)

The schemas in `packages/config/lib/content.ts` are strict, and readers parse API responses with them. One unknown label therefore fails the whole response, and the page falls back to its build's copy, so every published copy change disappears until that page is rebuilt.

- [ ] The readers accept unknown fields in a response and drop them: the public site (`apps/site/src/components/runtime-settings.ts`), the guest Worker (`apps/site/src/guest-copy.ts`), the workspace not-found page (`apps/web/workspace-guard-not-found.ts`) and the staff console (`apps/web/src/staff-console-client.ts`). Known fields are still validated.
- [ ] Publishing stays strict. The API still rejects a settings change with an unknown field, and never stores one.
- [ ] The staff console does not drop an unknown field silently when it edits and publishes settings from a newer API. Either it keeps the field or it refuses to publish and says why.
- [ ] The generated OpenAPI response schemas allow extra fields, so `tooling/openapi/check-breaking.sh` passes when a label is added and still fails when one is removed or its type changes. Request schemas do not change. Do not weaken the check itself.
- [ ] For each reader, a test sends a response with one extra label and sees the published copy applied. It fails on the current code.

## Comments

- 2026-12-30: Found while merging the UI SDK migration. The Compatibility check failed on PRs #17 (`uiLabels.back`), #19 (`uiLabels.resizeDrawer`) and #20 (`uiLabels.slidePosition`) with `response-optional-property-added` and `response-required-property-added`. The owner accepted the three failures once, because nothing is deployed yet.
