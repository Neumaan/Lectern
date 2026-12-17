# D-008 — Export matrix per artifact type

- **Grade:** C — confirmed in grilling rounds 4 and 5
- **Evidence:** `00-grilling-decision-log.md` §§8, 9, 23
- **Status:** accepted

## Decision

| Artifact | Exports |
|---|---|
| Slides | PPTX, PDF, PNG, standalone HTML, share link |
| Docs | DOCX, PDF, Markdown, HTML, share link |
| Sheets | XLSX, CSV, PDF, share link |
| Markdown | `.md`, PDF, HTML, share link |

## Consequences

Phase one ships editable PPTX, whole-deck PDF, one PNG per slide rendered from its HTML, a standalone HTML download and a share URL that opens the web viewer with guest comments. The HTML download packages the saved deck revision with its styles and assets for offline viewing. The table also records formats for later artifact types.

Google Slides export is outside launch scope. Exporters are configuration entries with a runner, MIME type and option schema. Owner exports use the saved revision selected for export. The guest viewer and enabled guest downloads use the published revision. [Publishing](../03-spec/sharing-comments.md#publishing)
