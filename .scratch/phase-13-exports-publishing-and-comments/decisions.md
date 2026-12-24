# Phase 13 decisions

[Roadmap](../../docs/roadmap.md) · [Phase specification](spec.md)

## D-006 — Role-based links, guest comments, view analytics

- **Grade:** C — confirmed in grilling rounds 2 and 4
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §§4, 9, 25–27
- **Status:** accepted

### Decision

V1 supports one active share grant per artifact. The owner explicitly publishes a saved revision and can disable its share link. Updates are manual by default. The owner may enable Live updates to publish saved edits after a short delay. The grant carries a view or comment role and can have password protection, an expiry and optional guest downloads. The owner can enable aggregate view analytics on the grant. Per-slide drop-off and individual viewer tracking are deferred. [Publishing](spec.md#publishing)

### Consequences

Guest permissions apply to the published revision. A Slides publication includes all slides. Guest commenting uses a display name through a comment grant. Editing is an owner capability. [Publishing and guest access rules](spec.md#sharing-comments-and-analytics)

## D-008 — Export matrix per artifact type

- **Grade:** C — confirmed in grilling rounds 4 and 5
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §§8, 9, 23
- **Status:** accepted

### Decision

| Artifact | Exports |
|---|---|
| Slides | PPTX, PDF, PNG, standalone HTML, share link |
| Docs | DOCX, PDF, Markdown, HTML, share link |
| Sheets | XLSX, CSV, PDF, share link |
| Markdown | `.md`, PDF, HTML, share link |

### Consequences

Phase one ships editable PPTX, whole-deck PDF, one PNG per slide rendered from its HTML, a standalone HTML download and a share URL that opens the web viewer with guest comments. The HTML download packages the saved deck revision with its styles and assets for offline viewing. The table also records formats for later artifact types.

Google Slides export is outside launch scope. Exporters are configuration entries with a runner, MIME type and option schema. Owner exports use the saved revision selected for export. The guest viewer and enabled guest downloads use the published revision. [Publishing](spec.md#publishing)

## D-012 — Comments over SSE with polling fallback

- **Grade:** C — confirmed in grilling rounds 4 and 5
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §9
- **Status:** accepted

### Decision

Comments are delivered over Server-Sent Events from the main application. Polling is the fallback when a network buffers the stream. No new service or dependency is introduced for the comments transport itself. Upstash Redis was accepted later for rate limits, job progress and view counters in D-026; it is not part of the comments transport.

### Consequences

The target is for comments to appear within about a second. The transport and poll interval are configuration values. [Guest commenting rules](spec.md#comments)

## D-016 — Converter request contract

- **Grade:** A for verified calls and catalog discovery. C for source handler assignments.
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §§8.2, 23, 25
- **Status:** accepted

### Decision

`POST /v1/convert` on the converter accepts `multipart/form-data` with a `file` part and a `to` part. A request without an input source returns `provide one of file, html or url`. A request without `to` returns `to is required`.

Verified calls: sending a `.html` file with `to=pdf` returned HTTP 200 with `application/pdf`, 12,998 bytes, `%PDF-1.4`, `Skia/PDF`, font objects and `/ToUnicode`; `to=md` returned HTTP 200 with `text/markdown`.

### Consequences

The verified HTML-file path is the integration baseline. The historical probe classified an inline HTML field as text. The catalog observed on 2026-12-16 documents inline HTML and URL inputs. Their conversion behavior still needs verification. The endpoint and timeout are configuration.

On 2026-12-15, public GETs to [formats](https://docconv-pl98.onrender.com/v1/formats), [OpenAPI](https://docconv-pl98.onrender.com/openapi.yaml), [Swagger UI](https://docconv-pl98.onrender.com/docs), [liveness](https://docconv-pl98.onrender.com/healthz) and [readiness](https://docconv-pl98.onrender.com/readyz) returned HTTP 200. The format catalog lists 38 routes. The readiness response was `{"checks":{"gotenberg":"ok"},"status":"ok"}`. The deployed API identifies itself as DocConv 1.0.0. The product uses the Gogonbutter name for this gateway. This check verified discovery and health responses. The route catalog and OpenAPI describe declared capabilities, including authenticated conversion, extraction, asynchronous jobs and PDF utilities.

On 2026-12-16, [the public catalog](https://docconv-pl98.onrender.com/v1/formats) returned HTTP 200. It advertised 38 distinct input/output pairs across 11 input categories and 10 output formats. Accepted file inputs listed in the catalog are HTML, Markdown, PDF, DOCX, XLSX, PPTX, ODT, ODS, ODP and EPUB. A public URL is the remaining input category. The listed outputs are DOCX, EPUB, HTML, JPG, JSON, Markdown, PDF, PNG, PPTX and plain text. The conversion API documents uploaded file, inline HTML and URL as source channels. The catalog check verifies discovery; authenticated behavior for individual routes still needs testing.

| Inputs | Documented paths relevant to generation |
|---|---|
| PDF, DOCX, XLSX, PPTX, HTML, EPUB | Native extraction into text, Markdown or JSON. OCR is outside this catalog. |
| Markdown | Read the source text directly. The converter also offers PDF, DOCX, HTML and EPUB outputs. |
| ODT, ODS, ODP | PDF output only in the catalog. PDF conversion followed by native extraction is a candidate pipeline that requires integration and fidelity tests. |
| Public URL | PDF, PNG or JPG via the converter. Content sourcing needs a validated URL-to-content path or a PDF-and-extraction pipeline. |

Raw source generation targets all ten file formats plus public URLs. The catalog lists no dedicated image-input route, CSV route, legacy Office route, or `.potx` route. PPTX native extraction supplies content. Phase one also supports importing PPTX as a reusable theme and as an editable deck. Those paths need PowerPoint structure that the published extraction API does not promise. Rendering a reference PDF can help verify visual fidelity.

### OCR integration

Launch decision Q96 assigns slide screenshots to the owner's existing DocConv OCR API. DocConv processes these screenshots and Slides consumes the response. The existing Xberg integration handles PDF ingestion as specified in the [import spec](../phase-10-sources-themes-and-brand-kits/spec.md#pdf-and-screenshot-ingestion).

The public [format catalog](https://docconv-pl98.onrender.com/v1/formats) and [OpenAPI document](https://docconv-pl98.onrender.com/openapi.yaml) returned HTTP 200 on 2026-12-16. They document native extraction routes. The screenshot OCR request parameters and returned text, layout and source positions still need authenticated verification.

## D-028 — Browser PPTX exporter

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §§13, 18, 24; D-008; D-010
- **Status:** accepted

### Decision

PPTX export runs in the user's browser. The exporter reads the rendered slide layout, builds native editable PowerPoint objects with PptxGenJS and packs the file with JSZip. It may write slide XML directly where the library cannot express a construct. SVG is rasterised where PowerPoint cannot keep it sharp.

Use image layers for complex visual effects and keep the other objects editable. Use a whole-slide image only when smaller image layers cannot preserve the result. The export result identifies any slide exported as a whole-slide image.

### Consequences

Editable PowerPoint objects can show the small layout drift documented in the research. A deck imported from a PowerPoint file can be saved as a reusable template and uses the same exporter as any other deck. See the [product scope](../../docs/product.md#scope).

## D-029 — PDF export path with rare Typst fallback

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §13; D-010; D-016; `PDF, Docs and Slides Export Full Review and Options.md` §measurements
- **Status:** accepted

### Decision

The existing Go converter at `POST /v1/convert`, called **Gogonbutter** by the user, is the primary server-side path for Slides PDF. Typst is eligible only when the Gogonbutter service or PDF API is unreachable. A reachable service's validation rejection or rendering failure surfaces as an export error. Exact outage classification and fallback implementation still need to be verified.

### Consequences

The catalog lists Chromium for HTML-to-PDF and Pandoc plus Typst for Markdown-to-PDF. The Markdown route describes a separate conversion from the intended Slides fallback. Engine execution belongs to the converter deployment. The current discovery evidence is recorded in D-016.
