# Assumptions

Assumptions are kept outside `docs/`. They are never cited as truth by the specification.

An assumption is temporary: grill it, verify it by decision, primary source or execution, then either promote it into `docs/01-decisions/` and `docs/02-adr/` or delete it.

## Current status

- The final public display name remains open. The product name is configurable. [Product identity](../docs/01-decisions/D-001-product-name.md)
- The approved baselines include the 512 MB main process allocation, one active deck-generation job per account, 500 pages per paginated source, 50 slides per deck and 24-hour deletion of temporary processing copies. Remaining configuration choices are tracked in the specs. [Configuration reference](../docs/03-spec/config-reference.md) · [Source retention](../docs/03-spec/import-export.md#source-retention)
- Product decisions awaiting confirmation are listed with the V1 inventory. [Open V1 choices](../docs/feature.md#v1-details-still-open)
