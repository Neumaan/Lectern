# 24. Let pages ignore published settings they do not know

Status: done

**What to build** — A page built before a new label existed keeps showing the rest of the published copy when a newer API sends that label.

**Blocked by** — None. Finish it before the first staging release: until then no older page is running against a newer API.

[Phase 5 · Browser and API behavior](../spec.md#browser-and-api-behavior) · [Decisions](../decisions.md#d-038--the-site-builds-with-its-settings-snapshot-and-applies-published-settings-after-load) · [Ticket 21](21-site-runtime-copy.md)

The schemas in `packages/config/lib/content.ts` are strict, and readers parse API responses with them. One unknown label therefore fails the whole response, and the page falls back to its build's copy, so every published copy change disappears until that page is rebuilt.

- [x] The readers accept unknown fields in a response and drop them: the public site (`apps/site/src/components/runtime-settings.ts`), the guest Worker (`apps/site/src/guest-copy.ts`), the workspace not-found page (`apps/web/workspace-guard-not-found.ts`) and the staff console (`apps/web/src/staff-console-client.ts`). Known fields are still validated.
- [x] Publishing stays strict. The API still rejects a settings change with an unknown field, and never stores one.
- [x] The staff console does not drop an unknown field silently when it edits and publishes settings from a newer API. Either it keeps the field or it refuses to publish and says why.
- [x] The generated OpenAPI response schemas allow extra fields, so `tooling/openapi/check-breaking.sh` passes when a label is added and still fails when one is removed or its type changes. Request schemas do not change. Do not weaken the check itself.
- [x] For each reader, a test sends a response with one extra label and sees the published copy applied. It fails on the current code.
- [x] Verify the negotiated response format on stage after PR #48 merges.

## Comments

- 2026-12-30: Found while merging the UI SDK migration. The Compatibility check failed on PRs #17 (`uiLabels.back`), #19 (`uiLabels.resizeDrawer`) and #20 (`uiLabels.slidePosition`) with `response-optional-property-added` and `response-required-property-added`. The owner accepted the three failures once, because nothing is deployed yet.
- 2026-12-30: `ignoreUnknownFields` in `packages/config/lib/unknown-fields.ts` drops unknown fields for the pages. The staff console loads history with `keepUnknownFields`, so a draft publishes a newer setting unchanged and still refuses one that no loaded version has.
- 2026-12-30: PR #47 shipped the tolerant readers to stage. PR #48 keeps the original JSON label keys fixed. The workspace and staff console request `application/json; profile=labels` to receive additional labels. Publishing from an older console is refused if the active version contains a label it cannot display.
- 2026-12-30: The first contract draft widened 209 objects. The revised contract adds a response format only to operations that return UI labels. Existing responses and all request schemas stay strict. The checker and CI rules are unchanged.
- 2026-12-31: Verified on `stage` after PR #48 (`4dccc00e`) and PR #52 (`a77c8557`) merged. Commit `37af6c83` added `siteSignIn`, `siteGetStarted` and `siteSignInHelp` outside `originalLabelNames`, and PR #52's Compatibility checks job (run `52951158706`, job `163940879833`) passed `oasdiff breaking` ("No breaking changes to report, but the specs are different.") and Schemathesis v4.36.5 (`861 generated, 861 passed`). Strengthened `apps/api/src/label-profile.test.ts` on `createConfigTestHarness` (PGlite) to verify `siteSignIn` stripping/inclusion across `/rpc/workspace/content`, `/internal/config/history`, `/internal/config/review` and `/internal/config/publish` (plus 202 stripping on the standalone Fastify hook test), `Vary: Accept` on both plain and profile replies, and legacy publish overwrite refusal (`400 VALIDATION_ERROR` with `activeVersion: 1`, 1 version row and 1 audit row unchanged). `apps/api/src/label-profile.test.ts` (6 tests) and `pnpm check:changed`, `pnpm typecheck`, `pnpm knip`, `pnpm dup` and `pnpm deps:check` passed.
