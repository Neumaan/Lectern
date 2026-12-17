# Import and export

## Import

The import catalog records the accepted input channels and formats per target artifact type. Each entry specifies the handler, accepted file extensions and MIME types where applicable, and a maximum size with its unit. File limits are in bytes. Text limits specify a character count. URL inputs identify the accepted input channel and the resulting fetch limits. Enforce the declared contract server-side.

Configure 500 pages per paginated source and 50 slides per deck as the V1 ceilings. Show applicable limits before generation. The table below maps each source to its handler or an advertised route. Additional DocConv formats and the verified converter request contract are in [D-016](../01-decisions/D-016-converter-contract.md). Authenticated DocConv route tests and the remaining input limit values are open.

| # | Source | Handler and evidence |
|---|---|---|
| 1 | Topic or short prompt | Send the prompt to deck planning. |
| 2 | Pasted text | Use the text directly as source material, including pasted meeting transcripts and tables supplied in AI chat. |
| 3 | PDF | Xberg for PDF ingestion. Verify the existing integration with text-based and scanned PDF fixtures. |
| 4 | Word file | DocConv advertises DOCX to Markdown, text or JSON for source material. Legacy `.doc` requires separate support. |
| 5 | PowerPoint file | DocConv advertises PPTX to Markdown, text or JSON for source material. Theme reuse and editable deck import use the separate PresentationML workflow. |
| 6 | Excel or CSV file | DocConv advertises XLSX to Markdown, text or JSON. CSV needs a separate handler. |
| 7 | Website link | Use the web research workflow for source text. DocConv advertises URL rendering to PDF, PNG or JPG. Rendering a page to PDF and then extracting it with Xberg is a candidate path that still needs verification. |
| 8 | YouTube link | Caption or transcript ingestion needs a separate handler. Offer pasted transcripts when captions are unavailable. |
| 9 | Slide screenshot | DocConv OCR API. Authenticated contract verification pending. |

A single deck can combine different source types. Direct audio and video transcription, meeting capture and Google Drive, Gamma and Tome integrations are deferred. Downloaded files in supported formats use the regular upload flow.

### Recovered assets and chart data

Show a preview and offer reuse for figures, diagrams and tables that the assigned handler can reliably recover. Keep verified values and available cell references for editable charts. To refresh a chart, use the updated table the owner supplies in AI chat. Live spreadsheet syncing is deferred.

### Imported layouts and missing source text

Keep supported PowerPoint objects editable. Use a visual replacement for an unsupported object when doing so preserves the imported layout, with no per-object label in the editor. Validate native chart and SmartArt import, animation and `.potx` separately before offering them. If YouTube captions are unavailable, offer pasted transcripts.

### PDF and screenshot ingestion

Route PDF uploads to the existing Xberg integration. Send slide screenshots to DocConv's OCR API. Slides stores the normalized result from the assigned handler. Stream uploads where supported to avoid buffering whole files in the main app. See [D-016](../01-decisions/D-016-converter-contract.md#ocr-integration) for the DocConv contract.

1. Store returned text as Markdown. Preserve page numbers and region coordinates when the handler returns them. Use returned OCR positions and layout data to reconstruct editable slide content from screenshots when supported.
2. Keep verified table cells or chart series from the response as structured records. Link returned figure images from the Markdown. Build editable charts when verified values are available. Use the returned figure as visual evidence when values are unavailable, and ask for the underlying data if the customer wants an editable chart.
3. Verify that text-based and scanned PDF fixtures go through Xberg and that slide screenshot fixtures go through DocConv OCR. Check representative charts and graphs before finalizing the adapter contracts.

These steps produce source data for Slides. They do not enable a separate Markdown or PDF artifact type.

The side-by-side view of a screenshot and its editable reconstruction remains an [open V1 decision](../00-grilling-decision-log.md#index-round-4-decisions).

### Source retention

Keep original uploads private while a saved deck references them. Delete temporary processing copies after 24 hours.

## Export

Owner exports read the saved revision selected for export. The guest viewer and enabled guest downloads use the published revision and its guest visibility rules. Exporter entries declare an ID, target artifact types, a runner, a MIME type and an option schema. [Publishing](sharing-comments.md#publishing)

| Artifact | Exports |
|---|---|
| Slides | PPTX, PDF, PNG, standalone HTML, share link |
| Docs | DOCX, PDF, Markdown, HTML, share link |
| Sheets | XLSX, CSV, PDF, share link |
| Markdown | `.md`, PDF, HTML, share link |

PPTX generation runs in the browser. HTML-to-PDF conversion uses the existing converter service. The standalone Slides HTML download packages the saved revision with the styles and assets it needs for offline viewing. Google Slides export is outside scope.

Decisions: [D-007](../01-decisions/D-007-imports.md), [D-008](../01-decisions/D-008-export-matrix.md), [D-010](../01-decisions/D-010-browser-first.md), [D-016](../01-decisions/D-016-converter-contract.md), [D-017](../01-decisions/D-017-slide-format.md).
