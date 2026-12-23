# Artifact types

The enabled type list is configuration. Phase one releases Slides and every output in its row. Other rows describe later releases.

An artifact's type is selected at creation and stays fixed. Each type has its own content model, editor, viewer and file exporters. The artifact lifecycle supplies identity, revision history, publishing and share links across types. An owner who wants a different type creates a new artifact.

| Type | Release | Planned exports |
|---|---|---|
| Slides | Phase one | Editable PPTX, whole-deck PDF, per-slide PNG, standalone HTML, share link with guest comments |
| Docs | Later | DOCX, PDF, Markdown, HTML, share link |
| Sheets | Later | XLSX, CSV, PDF, share link |
| Markdown | Later | `.md`, PDF, HTML, share link |

PDF is produced by an exporter; it is not a type. Design artifacts, sites and a PDF editor are excluded.

Slides use a JSON index plus one restricted-HTML file per slide, with shared theme CSS. The allowed HTML and CSS subset is configuration pending further drilling.

Decisions: [D-002](../01-decisions/D-002-artifact-types.md), [D-003](../01-decisions/D-003-pdf-is-export.md), [D-004](../01-decisions/D-004-no-design-type.md), [D-008](../01-decisions/D-008-export-matrix.md), [D-017](../01-decisions/D-017-slide-format.md).
