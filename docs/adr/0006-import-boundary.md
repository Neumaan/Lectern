# 0006 — Import boundary

- **Context:** Nine import sources are in scope. Each has different parsing needs and byte limits.
- **Decision:** Represent each import source as configuration naming a handler, accepted MIME types, byte caps and target artifact types. See the [import spec](../../.scratch/phase-10-sources-themes-and-brand-kits/spec.md#import) for current handler assignments.
- **Consequences:** Source entries can be added through configuration. The pipeline can use different handlers for different sources.
- **Alternatives:** A single universal parser was rejected because no verified choice covers all sources within the memory budget. Hard-coded per-source code was rejected because sources must be configurable.
- **Status:** accepted
- **Grade:** C
- **Evidence:** [D-007](../../.scratch/phase-10-sources-themes-and-brand-kits/decisions.md#d-007--nine-import-sources)
