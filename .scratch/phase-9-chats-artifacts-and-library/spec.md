# Phase 9 specification

[Roadmap](../../docs/roadmap.md) · [Phase decisions](decisions.md)

## Phase work

1. Persist a chat on its first submitted message and allow it to reopen before generation. Open artifacts in their originating chat through the agreed workspace route.
2. Add ordered slide IDs and saved revisions, then library listing, search, pagination, archival and deletion rules.
3. Duplicate a saved deck with a new chat, artifact and page IDs and independent private history. Prove removed-slide fallback for owners and carry the rule to the guest viewer in Phase 13.

## Spec 7. Chat, artifacts, and deck library

**Depends on.** Specs 4, 19, 20.

**Covers.** Persist a chat on the first submitted message. Define library search, reopen, archive and delete rules. Set an artifact's type at creation and use it to select its editor every time the artifact reopens. Preserve planned page IDs on retries and duplicate saved editable content into a new chat with fresh artifact and page IDs. [Data rules](../phase-3-database-and-storage/spec.md#graded-rules) · [Artifact routes](../phase-8-public-website-and-onboarding/spec.md#artifact-routes)

**Related sources.** [Signed-in workspace](../phase-8-public-website-and-onboarding/spec.md#signed-in-workspace) · [Chat and planned slide identity · Q1–Q2](../../docs/archive/research/early-grilling.md#index-round-1-decisions) · [Archival, duplication and removed slides · Q9–Q11](../../docs/archive/research/early-grilling.md#index-round-2-decisions) · [Independent copies and chat creation · Q17–Q18, Q22](../../docs/archive/research/early-grilling.md#index-round-3-decisions) · [Fixed artifact type and shared contracts](../phase-2-shared-packages/decisions.md#32-phase-2-shared-packages) · [D-002](../phase-2-shared-packages/decisions.md#d-002--four-artifact-types) · [D-005](decisions.md#d-005--standalone-app-with-artifact-panel) · [D-023](../phase-3-database-and-storage/decisions.md#d-023--persistence-and-object-storage) · [D-027](../phase-12-editor-presenter-and-fidelity/decisions.md#d-027--editor-and-ui-libraries)

**Done when.** A chat reopens before generation. Two artifacts reopen in the correct chat. Duplicating a deck creates private, independent history and identity. Archival preserves library access, and deletion enforces the agreed lifecycle.

**Open or to verify.** Define library pagination, filtering and search behavior. Carry removed-slide routing through the owner and guest paths.
