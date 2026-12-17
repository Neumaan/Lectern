# D-017 — Slide format is restricted HTML with a JSON index

- **Grade:** C — confirmed in grilling round 2
- **Evidence:** `00-grilling-decision-log.md` §§4, 25–26
- **Status:** accepted

## Decision

A deck is stored as a JSON index plus one restricted-HTML file per slide. The HTML subset is the set the browser renderer and exporters can express. A shared CSS file carries theme tokens.

## Consequences

The exporter reads rendered layout, so the browser and the exported file stay aligned. The earlier claim that a deck is JSON only is research and is not followed. The allowed element and style set is configuration pending further drilling.

Run deterministic render scripts to detect clipping, missing assets and unintended text overlap. Attempt bounded repair, including reflowing or splitting content. Ask before dropping factual material and surface unresolved issues on the affected slide. Validation thresholds are configurable and need fixture results before they are set.
