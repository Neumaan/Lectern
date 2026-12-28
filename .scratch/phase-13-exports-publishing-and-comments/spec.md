# Phase 13 specification

[Roadmap](../../docs/roadmap.md) · [Phase decisions](decisions.md)

## Phase work

1. Export the selected saved revision as editable PPTX, whole-deck PDF, per-slide PNG and offline HTML. Preserve supported editable objects and disclose whole-slide image fallbacks.
2. Publish the whole saved revision with one active share grant. Support manual updates by default and opt-in Live updates for saved edits. Test guest refresh, view and comment access, password, expiry, revocation and same-link reactivation.
3. Open the published revision through the Astro guest route. Show written citations, preserve supported comment anchors, and support display names, guest downloads, and SSE with polling fallback for comments.
4. Verify guest cache and revocation behavior and that notes, chats, originals and structured citations stay private. Exercise removed-slide fallback.
5. Run one staging journey from signup and a provider-approved test payment through A2UI, live generation, editing, all exports and a guest viewing and commenting on the published deck.

## Spec 13. Exports and downloads

**Depends on.** Specs 11, 12, 19, 20.

**Covers.** Export the selected saved revision as editable PPTX, whole-deck PDF, per-slide PNG and offline HTML. Define owner and guest permissions, fallback disclosures, presenter notes and native versus raster PPTX output. [Export catalog](../phase-10-sources-themes-and-brand-kits/spec.md#export) · [PPTX decision](decisions.md#d-028--browser-pptx-exporter) · [PDF decision](decisions.md#d-029--pdf-export-path-with-rare-typst-fallback)

**Related sources.** [Guest sharing](../phase-8-public-website-and-onboarding/spec.md#guest-sharing) · [Panels, dialogs and route states](../phase-8-public-website-and-onboarding/spec.md#panels-dialogs-and-route-states) · [Offline HTML output · Q83](../../docs/archive/research/early-grilling.md#23-reconcile-the-notebench-build-plan-with-launch-decisions) · [Editable PPTX and disclosed fallback · Q89](../../docs/archive/research/early-grilling.md#24-slides-creation-editing-and-export-fidelity) · [Guest downloads and private data · Q14](../../docs/archive/research/early-grilling.md#index-round-2-decisions) · [Visible citations · Q19](../../docs/archive/research/early-grilling.md#index-round-3-decisions) · [D-003](../phase-0-scope-and-readiness/decisions.md#d-003--pdf-is-an-export-format) · [D-008](decisions.md#d-008--export-matrix-per-artifact-type) · [D-010](../phase-12-editor-presenter-and-fidelity/decisions.md#d-010--browser-first-rendering-with-the-existing-converter) · [D-016](decisions.md#d-016--converter-request-contract) · [Per-artifact export rationale](../../docs/adr/0007-export-per-artifact-type.md)

**Done when.** Each supported output opens in its target viewer. Offline HTML works without the network, supported PPTX objects stay editable, and whole-slide image fallbacks are identified.

**Open or to verify.** Verify authenticated PDF conversion, editable PPTX and offline HTML artifacts. The supplied prototype fixtures are absent from this workspace.

## Spec 14. Publishing, sharing, and guest comments

**Depends on.** Specs 7, 12, 13, 19, 20, 22.

**Covers.** Publish the whole saved deck revision with one active share grant, manual updates by default, and opt-in Live updates for saved edits. Cover same-link reactivation, view and comment access, passwords, expiry, guest downloads, display names, comment anchors and live SSE with polling fallback. [Sharing rules](#sharing-comments-and-analytics) · [Guest routes](../phase-8-public-website-and-onboarding/spec.md#guest-sharing)

**Related sources.** [Guest controls · Q106–Q107](../../docs/archive/research/early-grilling.md#user-decisions-on-q90q120) · [Grant and publication · Q3–Q5](../../docs/archive/research/early-grilling.md#index-round-1-decisions) · [Revocation, visibility and comment anchors · Q12–Q16](../../docs/archive/research/early-grilling.md#index-round-2-decisions) · [Citations and display names · Q19–Q20](../../docs/archive/research/early-grilling.md#index-round-3-decisions) · [Saved revisions and Live updates](../phase-2-shared-packages/decisions.md#32-phase-2-shared-packages) · [D-005](../phase-9-chats-artifacts-and-library/decisions.md#d-005--standalone-app-with-artifact-panel) · [D-006](decisions.md#d-006--role-based-links-guest-comments-view-analytics) · [D-012](decisions.md#d-012--comments-over-sse-with-polling-fallback) · [D-035](../phase-14-privacy-support-and-analytics/decisions.md#d-035--share-and-view-analytics-implementation) · [Comments transport rationale](../../docs/adr/0005-comments-over-sse.md)

**Done when.** With Live updates off, saved edits stay private until the owner publishes. With it on, successfully saved edits publish after a short delay. Open guest viewers update without a manual reload. Guests see the published deck and written citations. Revocation, expiry, comment permissions and removed-slide fallback behave as agreed. Private notes, chat and sources stay private.

**Open or to verify.** Verify publication, revocation and caching together with spec 21. Define remaining viewer states and aggregate analytics behavior under spec 30.

## Sharing, comments and analytics

An artifact has its own [share URL](../phase-8-public-website-and-onboarding/spec.md#guest-sharing). A share grant gives guests view or comment access to the published artifact. Editing is available to the owner with an active paid entitlement.

### Publishing

Publishing a deck includes every slide in the saved revision. By default, the owner explicitly publishes updates to the same link.

The owner can enable **Live updates** on the share link. It is off by default. When enabled, publish the newest successfully saved revision after a short delay. Explain to the owner that saved edits become guest-visible. When the owner turns it off, keep the last published revision and return to manual publishing. Recheck current link and publishing permissions before committing an automatic update.

Open guest viewers with a valid grant pick up newly published revisions promptly without a manual reload in both modes. Spec 14 owns delivery, fallback timing and verification.

Speaker notes, chat history and original uploaded files stay private in the guest viewer and guest downloads. Owner exports follow the [export catalog](../phase-10-sources-themes-and-brand-kits/spec.md#export).

Citations written on the slides remain visible to guests in the viewer and guest downloads. Structured citation details stay in the signed-in workspace.

### Link controls

V1 supports one active share grant per artifact. The owner selects the role and can configure password protection, expiry, guest downloads and view analytics. The owner can disable the link to end guest access. Guest downloads require the owner to enable them on the grant.

An owner with active paid access can re-enable a link they disabled. Its existing URLs work again. Explain this before the owner re-enables the link. Staff-disabled access follows the [moderation rules](../phase-6-accounts-and-access/spec.md#shared-artifact-reports).

Existing links remain active after the owner's paid access expires until link expiry, revocation or artifact deletion. The owner can revoke access after expiry. Publishing an update requires active paid access.

The guest procedures enforce the guest share route rate limit, 120 requests per minute per client address by default, as a **Runtime setting** in `@acme/config` `policies.ts` through the `@acme/security` rate-limit control. A refused guest gets the generic refusal and learns nothing about the artifact. [Phase 6 Q33 and Q38](../phase-6-accounts-and-access/decisions.md#round-4-decisions)

### Comments

Guests with comment access provide a display name when submitting a first comment. They can comment through the share grant without creating an account.

Comments are delivered over Server-Sent Events from the main application. Polling is the fallback when a network buffers the stream. Transport and poll interval are configuration values. No third service or realtime vendor is introduced.

When the owner publishes an update, comments stay attached to slides whose page IDs are present in the new revision. Keep comments on removed slides in owner-only history.

### Analytics

Links with view analytics enabled record aggregate view activity against the artifact. Per-slide drop-off and individual viewer tracking are deferred. Hosted PostHog provides product analytics and flags.

### Exclusions

Real-time multi-user editing is outside scope.

Decisions: [D-005](../phase-9-chats-artifacts-and-library/decisions.md#d-005--standalone-app-with-artifact-panel), [D-006](decisions.md#d-006--role-based-links-guest-comments-view-analytics), [D-012](decisions.md#d-012--comments-over-sse-with-polling-fallback), [D-015](../phase-1-monorepo-and-quality-baseline/decisions.md#d-015--toolchain-and-hosting).
