# Notebench build plan

Build an AI workspace that turns a brief and source files into a polished **PowerPoint deck or Word document**. The user previews the result, asks AI to revise a slide or section, and downloads the file. Visual quality and a fast revision loop come before a full manual editor.

This plan assumes the **commercial SaaS is the first delivery**. The same parsers, project formats, and exporters should be usable in the original local edition. Hosted inference and local inference can sit behind the same model interface. Customer projects in the SaaS live on the server. An offline edition would ship its own dependencies and use local models and storage.

## What the AI writes

| Task | AI output | What the application saves |
| --- | --- | --- |
| Generate a deck | A deck brief, restricted HTML for each slide, a shared stylesheet in Creative mode, slide-specific CSS as needed, and data for charts | Slide HTML, required shared CSS, ordered slide IDs, notes, citations, and assets |
| Revise a slide | Replacement HTML or a targeted change for the selected slide | A validated revision of the slide |
| Generate a document | Markdown with references to sources and images | A structured document with stable section, block, and table-cell IDs |
| Revise a document | JSON operations with replacement text or Markdown | A validated revision of the targeted blocks or cells |

The model writes the deliverable content and layout. Application-owned code validates it, renders the preview, and generates downloadable files.

## Slides

### Authoring and preview

1. Ask the AI to plan the whole deck before it writes slides. The brief contains the audience, narrative, evidence, and visual direction. Each slide gets a purpose and an intended composition.
2. Offer two design modes. **Creative** is the default. The model designs a deck-wide theme for the brief, including a palette, fonts from the supported catalog, and image direction. **Template** starts with a design the user selects, and the model chooses and adapts the template's permitted layouts. Both modes use CSS grids for alignment and positioned layers for image crops and overlaps. The [slides specification](SLIDES.md) defines the skills and CSS contract.
3. Save the deck plan and required shared `theme.css` before writing slides. Generate and render `cover.html` first, then start the content at `slide-01.html`. Save optional CSS only for slides that need their own styles. Use stable IDs for targeted edits, keep chart values alongside their HTML slot, and resolve assets within the project. Validate HTML and CSS before rendering.
4. Render on a fixed 16:9 canvas in the user's browser. Check clipping, missing assets, and unintended text overlap. Review a contact sheet before final export. Give the user a way to regenerate a weak slide and restore an earlier revision.

### PPTX export decision

Slides launch with PowerPoint, PDF, and standalone HTML downloads, all generated from the same saved revision. The hosted PDF path sends approved HTML to DocConv for conversion.

**Ship a browser-side hybrid exporter.** Use the same approved HTML for preview and export. Measure the layout in the user's browser and generate the download there with PptxGenJS. Keep text, table cells, and chart data native where the design transfers well. Capture supported decorative layers as high-resolution images. A full-slide image is a fallback when rebuilding individual elements causes visible damage and a reliable capture is available. Show which slides used that fallback.

The three PowerPoint files used the same cover, content slide, and street diagram from the Quiet City HTML prototype (`fixtures/quiet-city.html`, absent from checkout). All three opened and rendered in PowerPoint.

| Tested route | Result |
| --- | --- |
| Supplied HTML converter (`fixtures/quiet-city-01-supplied-skill.pptx`, absent from checkout) | Converted HTML into editable objects with the supplied scripts. It substituted the headline font and simplified the cover crop. Use it as a reference for browser measurements and layout checks. |
| Claude-style direct generation (`fixtures/quiet-city-02-claude-direct.pptx`, absent from checkout) | A direct PptxGenJS script created editable text and a diagram made from native shapes. This route is useful when the app has structured data or needs precise control over native objects. |
| Gamma-inspired grid recreation (`fixtures/quiet-city-03-gamma-grid.pptx`, absent from checkout) | The local recreation matched the HTML cover crop most closely. It used editable text by line over rendered artwork and diagram backgrounds. Use this as the fidelity baseline. |

The Gamma-inspired test represents our local implementation of the layout idea. For production, group text into meaningful boxes wherever export fidelity allows, so editability is more useful than one box per rendered line. The prototype establishes the approach. Native tables and charts, long text, and multilingual slides still need dedicated fixtures.

Test browser-side export against the Quiet City cover before committing to a capture method. The existing comparison used headless screenshots. Verify the original crop and editable title from a normal browser tab. DocConv's advertised HTML-to-PPTX route remains an optional whole-slide image fallback after an end-to-end test.

## Docs and Markdown

**Author in Markdown, save structured blocks, and export from that saved document.**

The Docs specification (`DOCS.md`, absent from checkout) covers the AI skills, document source files, styling, revisions, export worker, and checks for all four formats.

1. Give the model the brief and relevant source passages with citation IDs. It writes Markdown for headings, paragraphs, lists, and tables. It refers to known assets and citations through explicit IDs that the app can resolve.
2. Parse the Markdown into a document tree. Assign stable IDs across the document for headings, paragraphs, rows, and cells. Preserve references to figures, captions, and sources. Version each saved revision.
3. Render the tree to styled HTML for the preview. Let users choose a document style that controls typography, spacing, page size, and margins.
4. Apply AI revisions as validated operations. A request to shorten a summary replaces the selected block’s content. A request to change a table value targets that cell. Check the target’s version before applying the edit so an older response cannot overwrite a newer change.

For example, the AI can draft this:

```markdown
## Pilot results

The pilot ran for four weeks.

| Quarter | Sources reviewed |
| --- | ---: |
| Q2 | 49 |
```

If the user asks to change the Q2 value, the AI receives the cell ID and can return:

```json
{
  "op": "replaceCell",
  "cellId": "cell-q2-reviewed",
  "expectedVersion": 1,
  "text": "47"
}
```

The app applies the operation to the document tree, refreshes the preview, and can regenerate every export from the new revision.

| Download | Generation path |
| --- | --- |
| **DOCX** | Generate directly from the document tree with docx-js. Preserve native Word headings, numbered lists, tables, hyperlinks, bookmarks, images, and supported footnotes. Apply Word styles from the same style definitions used by the preview. |
| **PDF** | Send styled HTML to DocConv in the hosted app. Inspect page breaks, table headers, links, and selectable text. Word can paginate the same content differently. |
| **Markdown** | Serialize the document tree to Markdown and preserve source links. Include an asset bundle for downloads with images that need separate files. |
| **HTML** | Export a standalone page with styles and embedded images where practical. |

## Shared SaaS architecture

- **Web app** handles uploads, preview, AI revisions, downloads, and project history.
- **Ingestion** uses Xberg for supported formats. Store indexed passages and source locations so deck and document claims can point to the original page, slide, or cell. Add OCR or transcription to the supported formats only as those paths are integrated and tested.
- **Project storage** uses a database for project records and revisions, with object storage for uploaded files, images, and completed exports. Every export names the exact revision it used.
- **Export execution** runs the primary PowerPoint export in the user's browser. Application-owned jobs handle server-generated files and use DocConv for hosted PDF rendering. That keeps headless Chromium off the 512 MB web app. Test the advertised DocConv routes with real output before launch.

## First release and acceptance tests

1. **Slides.** Run the Quiet City fixture through the hybrid exporter. Add a dense comparison and a chart with known values. Generate a complete deck from a real brief, revise one slide, and open the downloaded file in PowerPoint. Compare it with the approved preview. Check that the intended native chart data can be edited.
2. **Docs.** Generate a research brief with a citation, image, nested list, and table crossing a page boundary. Revise one paragraph and one cell. Export DOCX, PDF, and Markdown from the same revision. Check the cell value in all three, the Word table’s editability, the PDF page breaks, and that internal links jump to the intended heading.
3. **SaaS workflow.** Upload a single brief, generate both deliverables, make one AI revision in each, reopen the project, and download the revised files. Validate that the work is ready to send after those revisions.

The first release is ready when people can generate and revise a coherent deck and document from the same source material, and the files they download preserve the content and design they approved.
