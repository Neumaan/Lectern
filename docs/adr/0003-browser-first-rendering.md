# 0003 — Browser-first rendering with converter fallback

- **Context:** Rendering and export must stay accurate and cheap. The main process has a 512 MB limit. A converter service already exists.
- **Decision:** Render, edit and generate PPTX in the user's browser. Use the existing converter for the server-side jobs that need it, such as HTML to PDF. Runner choice is configuration.
- **Consequences:** Browser work costs no server memory. The converter contract is documented and verified by a live call. The converter is not designed or rebuilt here.
- **Alternatives:** Server-side Chromium rendering was rejected because it exceeds the main process memory budget. Exclusive browser rendering was rejected because some conversions need a server.
- **Status:** accepted
- **Grade:** C + A
- **Evidence:** [D-010](../../.scratch/phase-12-editor-presenter-and-fidelity/decisions.md#d-010--browser-first-rendering-with-the-existing-converter), [D-016](../../.scratch/phase-13-exports-publishing-and-comments/decisions.md#d-016--converter-request-contract)
