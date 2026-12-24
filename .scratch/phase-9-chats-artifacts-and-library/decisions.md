# Phase 9 decisions

[Roadmap](../../docs/roadmap.md) · [Phase specification](spec.md)

## D-005 — Standalone app with artifact panel

- **Grade:** C — confirmed in grilling rounds 1 and 2
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §§1, 4, 24, 27
- **Status:** accepted

### Decision

Slides is a standalone web app with a chat and an artifact panel. The signed-in artifact URL opens the editor in its originating chat. The share URL opens the published revision in a guest viewer. [Artifact routes](../phase-8-public-website-and-onboarding/spec.md#artifact-routes)

### Consequences

A chat can contain multiple artifacts. Each artifact has one originating chat and its own identity across editing and sharing. A duplicate receives a new chat, artifact ID and page IDs. [Data model](../phase-3-database-and-storage/spec.md#graded-rules)

The artifact panel opens when slide writing begins and provides preview, sharing and export for the whole artifact. Each artifact type has its own editor. For Slides, the deck is the artifact and the editable slides are its pages.
