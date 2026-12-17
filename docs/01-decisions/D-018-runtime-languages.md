# D-018 — Runtime languages

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** `00-grilling-decision-log.md` §13; graded from `techstack.md`, `techstack (1).md`, `techstack (2).md`, `techstack (5).md`, `techstack (7).md`, `techstack (8).md`, `techstack-final.md`, `techstack-verified.md`
- **Status:** accepted

## Decision

Application code is TypeScript on Node.js 26 LTS. There is no Python runtime service. Python tooling (Ruff, basedpyright, pytest, FastAPI, uv) is removed from the product stack; D-015 is amended accordingly. TypeScript uses the native compiler settled in D-015.

## Consequences

The converter runs as a separate Go service per D-010 and D-016. Slides calls it for the sources assigned in the [import spec](../03-spec/import-export.md#import).
