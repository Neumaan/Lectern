# Data model principles

Each artifact has one shared record for its identity, owner, originating chat, title and revision references. Each artifact type defines the canonical content of those revisions. Editors and the AI write to that model. Exporters read from it.

## Graded rules

- Save a new chat when the owner submits its first message. The owner can reopen that chat before it contains an artifact.
- Each artifact has one originating chat. A chat can contain multiple artifacts. The library reopens a saved artifact in its originating chat.
- Set the artifact's type when it is created and keep it fixed for its lifetime. An owner who wants to work in a different type creates a new artifact in that type. The new artifact has its own identity and revision history.
- Archive a chat with saved artifacts to hide it from recent history while keeping the library routes available. Permanent chat deletion is available after its artifacts have been deleted.
- A deck is a JSON index plus one restricted-HTML file per slide, with shared theme CSS.
- Each planned slide receives its page ID when the owner approves the outline. The ID is retained on retries of the same slide. [Artifact routes](page-map.md#artifact-routes)
- A duplicated deck opens in a new chat, copies the current saved editable content and gets a new artifact ID and new page IDs for all its slides. It starts private with its own revision history, share settings, comments and analytics.
- Types, themes, layouts, import handlers, exporters, roles and limits are configuration records, not literals in code.
- Configuration is versioned and validated on read.
- Comments and view events are separate records attached to an artifact. Slides comments use page IDs, so publishing a revision can preserve comments on retained slides. [Sharing and comments](sharing-comments.md#comments)
- Every write checks a version so a stale AI edit cannot overwrite a newer saved edit.
- Autosave creates versioned changes. Users can undo an AI revision or restore a saved version. Surface a version conflict when a stale change cannot be applied.

## Ungraded areas

The V1 entity schema and API payloads still need specification. Docs, Sheets and Markdown schemas belong to later release decisions. [Schema catalog plan](README.md#11-database-storage-and-data-contracts) · [Internal API plan](README.md#12-api-contracts-events-and-integrations)

Decisions: [D-009](../01-decisions/D-009-config-driven-runtime.md), [D-017](../01-decisions/D-017-slide-format.md).
