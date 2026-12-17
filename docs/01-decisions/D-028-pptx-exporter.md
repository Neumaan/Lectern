# D-028 — Browser PPTX exporter

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** `00-grilling-decision-log.md` §§13, 18, 24; D-008; D-010
- **Status:** accepted

## Decision

PPTX export runs in the user's browser. The exporter reads the rendered slide layout, builds native editable PowerPoint objects with PptxGenJS and packs the file with JSZip. It may write slide XML directly where the library cannot express a construct. SVG is rasterised where PowerPoint cannot keep it sharp.

Use image layers for complex visual effects and keep the other objects editable. Use a whole-slide image only when smaller image layers cannot preserve the result. The export result identifies any slide exported as a whole-slide image.

## Consequences

Editable PowerPoint objects can show the small layout drift documented in the research. A deck imported from a PowerPoint file can be saved as a reusable template and uses the same exporter as any other deck. See the [product scope](../03-spec/product.md#scope).
