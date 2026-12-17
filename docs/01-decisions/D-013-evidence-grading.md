# D-013 — Evidence, grades and assumptions are separated

- **Grade:** C — confirmed in grilling rounds 4 and 5
- **Evidence:** `00-grilling-decision-log.md` §8 and §9
- **Status:** accepted

## Decision

Research files are evidence only. A claim enters the specification only after it is verified by execution, by a primary source, or by a confirmed decision. Assumptions live in `assumptions/` at the repository root and are never cited by the specification.

## Consequences

`docs/04-evidence/registry.md` indexes evidence by path, hash and byte count. Assumptions are resolved by further grilling and then promoted or deleted. Research files are deleted one at a time after drilling.
