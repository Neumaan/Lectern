# Sharing, comments and analytics

An artifact has its own [share URL](page-map.md#guest-sharing). A share grant gives guests view or comment access to the published artifact. Editing is available to the owner with an active paid entitlement.

## Publishing

Publishing a deck includes every slide in the saved revision. By default, the owner explicitly publishes updates to the same link.

The owner can enable **Live updates** on the share link. It is off by default. When enabled, publish the newest successfully saved revision after a short delay. Explain to the owner that saved edits become guest-visible. When the owner turns it off, keep the last published revision and return to manual publishing. Recheck current link and publishing permissions before committing an automatic update.

Open guest viewers with a valid grant pick up newly published revisions promptly without a manual reload in both modes. Spec 14 owns delivery, fallback timing and verification.

Speaker notes, chat history and original uploaded files stay private in the guest viewer and guest downloads. Owner exports follow the [export catalog](import-export.md#export).

Citations written on the slides remain visible to guests in the viewer and guest downloads. Structured citation details stay in the signed-in workspace.

## Link controls

V1 supports one active share grant per artifact. The owner selects the role and can configure password protection, expiry, guest downloads and view analytics. The owner can disable the link to end guest access. Guest downloads require the owner to enable them on the grant.

An owner with active paid access can re-enable a link they disabled. Its existing URLs work again. Explain this before the owner re-enables the link. Staff-disabled access follows the [moderation rules](security.md#shared-artifact-reports).

Existing links remain active after the owner's paid access expires until link expiry, revocation or artifact deletion. The owner can revoke access after expiry. Publishing an update requires active paid access.

## Comments

Guests with comment access provide a display name when submitting a first comment. They can comment through the share grant without creating an account.

Comments are delivered over Server-Sent Events from the main application. Polling is the fallback when a network buffers the stream. Transport and poll interval are configuration values. No third service or realtime vendor is introduced.

When the owner publishes an update, comments stay attached to slides whose page IDs are present in the new revision. Keep comments on removed slides in owner-only history.

## Analytics

Links with view analytics enabled record aggregate view activity against the artifact. Per-slide drop-off and individual viewer tracking are deferred. Hosted PostHog provides product analytics and flags.

## Exclusions

Real-time multi-user editing is outside scope.

Decisions: [D-005](../01-decisions/D-005-standalone-app-and-panel.md), [D-006](../01-decisions/D-006-sharing-and-comments.md), [D-012](../01-decisions/D-012-comments-transport.md), [D-015](../01-decisions/D-015-toolchain.md).
