# D-016 — Converter request contract

- **Grade:** A for verified calls and catalog discovery. C for source handler assignments.
- **Evidence:** `00-grilling-decision-log.md` §§8.2, 23, 25
- **Status:** accepted

## Decision

`POST /v1/convert` on the converter accepts `multipart/form-data` with a `file` part and a `to` part. A request without an input source returns `provide one of file, html or url`. A request without `to` returns `to is required`.

Verified calls: sending a `.html` file with `to=pdf` returned HTTP 200 with `application/pdf`, 12,998 bytes, `%PDF-1.4`, `Skia/PDF`, font objects and `/ToUnicode`; `to=md` returned HTTP 200 with `text/markdown`.

## Consequences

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

## OCR integration

Launch decision Q96 assigns slide screenshots to the owner's existing DocConv OCR API. DocConv processes these screenshots and Slides consumes the response. The existing Xberg integration handles PDF ingestion as specified in the [import spec](../03-spec/import-export.md#pdf-and-screenshot-ingestion).

The public [format catalog](https://docconv-pl98.onrender.com/v1/formats) and [OpenAPI document](https://docconv-pl98.onrender.com/openapi.yaml) returned HTTP 200 on 2026-12-16. They document native extraction routes. The screenshot OCR request parameters and returned text, layout and source positions still need authenticated verification.
