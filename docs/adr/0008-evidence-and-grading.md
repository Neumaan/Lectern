# 0008 — Evidence and grading

- **Context:** The repository contains research from several sources with conflicting claims.
- **Decision:** Grade every decision as A, B or C. Research files are evidence only and are indexed by path, hash and byte count. Assumptions are stored outside `docs/` and are never cited as truth.
- **Consequences:** The specification is traceable to execution, primary sources or confirmed decisions. Research files are deleted one at a time after drilling.
- **Alternatives:** Treating research as requirements was rejected because it produced conflicting stacks and scopes. Deleting all research at once was rejected because grading needs its evidence.
- **Status:** accepted
- **Grade:** C
- **Evidence:** [D-013](../../.scratch/phase-0-scope-and-readiness/decisions.md#d-013--evidence-grades-and-assumptions-are-separated), [D-014](../../.scratch/phase-0-scope-and-readiness/decisions.md#d-014--exact-duplicates-removed-by-hash)
