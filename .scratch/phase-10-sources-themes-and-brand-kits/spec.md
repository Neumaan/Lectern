# Phase 10 specification

[Roadmap](../../docs/roadmap.md) · [Phase decisions](decisions.md)

## Phase work

1. Build brief, pasted text, upload, public URL and research intake. Apply configured limits and validate inputs and outbound access. Require approval before an external search sends necessary private source details. Verify data handling by enabled processors before they receive real customer material. [Source privacy](../phase-6-accounts-and-access/spec.md#customer-content-and-external-research)
2. Use Xberg for PDF ingestion and DocConv OCR for slide screenshots. Verify the agreed CSV, caption and PowerPoint extraction paths. Keep extraction and theme discovery separate from editable layout import.
3. Preserve evidence locators and verified table and chart data. Show defined states for unsupported, oversized or unreadable inputs and flag inconsistent source evidence.
4. Build Creative and Template inputs, the starter catalog, saved themes and brand kit rules. Detect conflicting template and brand locks here. Phase 11 presents and resolves the detected conflict with A2UI.
5. Verify the 24-hour processing-copy cleanup and the privacy of referenced originals. Complete editable PPTX layout import after the slide contract exists in Phases 11–12.

## Spec 8. Source intake, research, and citations

**Depends on.** Specs 7, 19, 20, 22.

**Covers.** Cover briefs, pasted text, uploads, public URLs and researched sources. Use Xberg for PDF and DocConv OCR for slide screenshots. Separate content extraction from editable PPTX import and theme extraction. Preserve evidence locators and verified chart and table values. [Import matrix](#import) · [PDF and screenshot intake](#pdf-and-screenshot-ingestion)

**Related sources.** [Panels, dialogs and route states](../phase-8-public-website-and-onboarding/spec.md#panels-dialogs-and-route-states) · [Sources and import approvals · Q93–Q98, Q109](../../docs/archive/research/early-grilling.md#user-decisions-on-q90q120) · [PDF and screenshot routing correction](../../docs/archive/research/early-grilling.md#pdf-routing-correction) · [Evidence, limits and deferred intake · Q121–Q128](../../docs/archive/research/early-grilling.md#confirmed-decisions) · [External research approval · Q9](../phase-0-scope-and-readiness/decisions.md#29-customer-and-operator-readiness) · [Open screenshot comparison · Q24](../../docs/archive/research/early-grilling.md#index-round-4-decisions) · [D-007](decisions.md#d-007--nine-import-sources) · [D-016](../phase-13-exports-publishing-and-comments/decisions.md#d-016--converter-request-contract) · [D-033](../phase-11-slide-format-and-ai-workflow/decisions.md#d-033--ai-and-media-adapters) · [Import boundary rationale](../../docs/adr/0006-import-boundary.md)

**Done when.** Representative accepted inputs yield useful text or assets with traceable locators. Unsupported, over-limit or unreadable inputs produce their agreed state. Conflicting or unsupported factual claims are surfaced.

**Open or to verify.** Verify the per-format handlers, including CSV and caption intake. Choose search providers, remaining input limits and the optional screenshot comparison.

## Spec 9. Themes, templates, and brand kits

**Depends on.** Specs 7, 8, 15, 18.

**Covers.** Specify Creative and Template flows, starter designs, saved themes, reusable brand kit assets and editable template fill. Distinguish visual rules from content instructions and resolve template and brand locks through A2UI before generation. [Deck creation](../../docs/product.md#creating-a-deck) · [PowerPoint import](../../docs/tech-stack.md#powerpoint-import-design)

**Related sources.** [Signed-in workspace](../phase-8-public-website-and-onboarding/spec.md#signed-in-workspace) · [Panels, dialogs and route states](../phase-8-public-website-and-onboarding/spec.md#panels-dialogs-and-route-states) · [Starter gallery and visual rules · Q99–Q100](../../docs/archive/research/early-grilling.md#user-decisions-on-q90q120) · [Creative, Template and brand kits · Q129, Q135–Q136](../../docs/archive/research/early-grilling.md#confirmed-decisions) · [Template and brand conflicts · Q7](../../docs/archive/research/early-grilling.md#index-round-1-decisions) · [D-009](../phase-4-api-foundation-and-runtime-configuration/decisions.md#d-009--everything-is-runtime-configuration) · [D-017](../phase-11-slide-format-and-ai-workflow/decisions.md#d-017--slide-format-is-restricted-html-with-a-json-index) · [D-027](../phase-12-editor-presenter-and-fidelity/decisions.md#d-027--editor-and-ui-libraries)

**Done when.** A brief uses the Creative flow, a supplied template uses the Template flow, reusable brand rules carry through editing and exports, and conflicting locks require a decision before writing slides.

**Open or to verify.** Set the starter catalog and prove editable theme and layout import against representative PowerPoint files.

## Import and export

### Import

The import catalog records the accepted input channels and formats per target artifact type. Each entry specifies the handler, accepted file extensions and MIME types where applicable, and a maximum size with its unit. File limits are in bytes. Text limits specify a character count. URL inputs identify the accepted input channel and the resulting fetch limits. Enforce the declared contract server-side.

Configure 500 pages per paginated source and 50 slides per deck as the V1 ceilings. Show applicable limits before generation. The table below maps each source to its handler or an advertised route. Additional DocConv formats and the verified converter request contract are in [D-016](../phase-13-exports-publishing-and-comments/decisions.md#d-016--converter-request-contract). Authenticated DocConv route tests and the remaining input limit values are open.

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

#### Recovered assets and chart data

Show a preview and offer reuse for figures, diagrams and tables that the assigned handler can reliably recover. Keep verified values and available cell references for editable charts. To refresh a chart, use the updated table the owner supplies in AI chat. Live spreadsheet syncing is deferred.

#### Imported layouts and missing source text

Keep supported PowerPoint objects editable. Use a visual replacement for an unsupported object when doing so preserves the imported layout, with no per-object label in the editor. Validate native chart and SmartArt import, animation and `.potx` separately before offering them. If YouTube captions are unavailable, offer pasted transcripts.

#### PDF and screenshot ingestion

Route PDF uploads to the existing Xberg integration. Send slide screenshots to DocConv's OCR API. Slides stores the normalized result from the assigned handler. Stream uploads where supported to avoid buffering whole files in the main app. See [D-016](../phase-13-exports-publishing-and-comments/decisions.md#ocr-integration) for the DocConv contract.

1. Store returned text as Markdown. Preserve page numbers and region coordinates when the handler returns them. Use returned OCR positions and layout data to reconstruct editable slide content from screenshots when supported.
2. Keep verified table cells or chart series from the response as structured records. Link returned figure images from the Markdown. Build editable charts when verified values are available. Use the returned figure as visual evidence when values are unavailable, and ask for the underlying data if the customer wants an editable chart.
3. Verify that text-based and scanned PDF fixtures go through Xberg and that slide screenshot fixtures go through DocConv OCR. Check representative charts and graphs before finalizing the adapter contracts.

These steps produce source data for Slides. They do not enable a separate Markdown or PDF artifact type.

The side-by-side view of a screenshot and its editable reconstruction remains an [open V1 decision](../../docs/archive/research/early-grilling.md#index-round-4-decisions).

#### Source retention

Keep original uploads private while a saved deck references them. Delete temporary processing copies after 24 hours.

### Export

Owner exports read the saved revision selected for export. The guest viewer and enabled guest downloads use the published revision and its guest visibility rules. Exporter entries declare an ID, target artifact types, a runner, a MIME type and an option schema. [Publishing](../phase-13-exports-publishing-and-comments/spec.md#publishing)

| Artifact | Exports |
|---|---|
| Slides | PPTX, PDF, PNG, standalone HTML, share link |
| Docs | DOCX, PDF, Markdown, HTML, share link |
| Sheets | XLSX, CSV, PDF, share link |
| Markdown | `.md`, PDF, HTML, share link |

PPTX generation runs in the browser. HTML-to-PDF conversion uses the existing converter service. The standalone Slides HTML download packages the saved revision with the styles and assets it needs for offline viewing. Google Slides export is outside scope.

Decisions: [D-007](decisions.md#d-007--nine-import-sources), [D-008](../phase-13-exports-publishing-and-comments/decisions.md#d-008--export-matrix-per-artifact-type), [D-010](../phase-12-editor-presenter-and-fidelity/decisions.md#d-010--browser-first-rendering-with-the-existing-converter), [D-016](../phase-13-exports-publishing-and-comments/decisions.md#d-016--converter-request-contract), [D-017](../phase-11-slide-format-and-ai-workflow/decisions.md#d-017--slide-format-is-restricted-html-with-a-json-index).
