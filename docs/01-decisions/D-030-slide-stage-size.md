# D-030 — Slide stage size

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** `00-grilling-decision-log.md` §13; D-009; D-017
- **Status:** accepted

## Decision

The slide stage default is 1920 by 1080 pixels, scaled to fit the viewport. The dimensions and the 4:3 variant are runtime configuration entries, not literals in the renderer or exporters.

## Consequences

Layouts, themes and exports read stage dimensions from configuration, so a size change needs no code change or redeploy.
