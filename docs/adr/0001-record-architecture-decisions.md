# 0001 — Record architecture decisions

- **Context:** The repository accumulated conflicting documents from several product framings. Decisions were implicit and could not be told apart from research.
- **Decision:** Keep a graded decision register and a set of ADRs. Only graded claims enter the specification. Research is indexed as evidence and removed after drilling.
- **Consequences:** Every architectural choice has an owner, a grade and evidence. Conflicting research cannot silently become a requirement.
- **Alternatives:** A single large specification was rejected because it mixes evidence with decisions and makes conflicts invisible.
- **Status:** accepted
- **Grade:** C
- **Evidence:** [D-013](../../.scratch/phase-0-scope-and-readiness/decisions.md#d-013--evidence-grades-and-assumptions-are-separated)
