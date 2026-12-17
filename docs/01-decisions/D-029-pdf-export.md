# D-029 — PDF export path with rare Typst fallback

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** `00-grilling-decision-log.md` §13; D-010; D-016; `PDF, Docs and Slides Export Full Review and Options.md` §measurements
- **Status:** accepted

## Decision

The existing Go converter at `POST /v1/convert`, called **Gogonbutter** by the user, is the primary server-side path for Slides PDF. Typst is eligible only when the Gogonbutter service or PDF API is unreachable. A reachable service's validation rejection or rendering failure surfaces as an export error. Exact outage classification and fallback implementation still need to be verified.

## Consequences

The catalog lists Chromium for HTML-to-PDF and Pandoc plus Typst for Markdown-to-PDF. The Markdown route describes a separate conversion from the intended Slides fallback. Engine execution belongs to the converter deployment. The current discovery evidence is recorded in D-016.
