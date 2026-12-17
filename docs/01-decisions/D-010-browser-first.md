# D-010 — Browser-first rendering with the existing converter

- **Grade:** C confirmed in grilling rounds 2 and 4; A verified by a live converter call
- **Evidence:** `00-grilling-decision-log.md` §8.2 and §8.3
- **Status:** accepted

## Decision

Rendering, editing and PPTX generation run in the user's browser wherever possible. The converter service is an existing tool used for server-side jobs such as HTML to PDF. It is not designed or built by this documentation.

## Consequences

Browser work costs no server memory. The converter contract is recorded in [D-016](D-016-converter-contract.md). Runner choice for each export is configuration.
