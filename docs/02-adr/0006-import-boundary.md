# 0006 — Import boundary

- **Context:** Nine import sources are in scope. Each has different parsing needs and byte limits.
- **Decision:** Represent each import source as configuration naming a handler, accepted MIME types, byte caps and target artifact types. See the [import spec](../03-spec/import-export.md#import) for current handler assignments.
- **Consequences:** Source entries can be added through configuration. The pipeline can use different handlers for different sources.
- **Alternatives:** A single universal parser was rejected because no verified choice covers all sources within the memory budget. Hard-coded per-source code was rejected because sources must be configurable.
- **Status:** accepted
- **Grade:** C
- **Evidence:** [D-007](../01-decisions/D-007-imports.md)
