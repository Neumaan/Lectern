# 0003 — Browser-first rendering with converter fallback

- **Context:** Rendering and export must stay accurate and cheap. The main process has a 512 MB limit. A converter service already exists.
- **Decision:** Render, edit and generate PPTX in the user's browser. Use the existing converter for the server-side jobs that need it, such as HTML to PDF. Runner choice is configuration.
- **Consequences:** Browser work costs no server memory. The converter contract is documented and verified by a live call. The converter is not designed or rebuilt here.
- **Alternatives:** Server-side Chromium rendering was rejected because it exceeds the main process memory budget. Exclusive browser rendering was rejected because some conversions need a server.
- **Status:** accepted
- **Grade:** C + A
- **Evidence:** [D-010](../01-decisions/D-010-browser-first.md), [D-016](../01-decisions/D-016-converter-contract.md)
