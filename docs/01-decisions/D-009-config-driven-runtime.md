# D-009 — Everything is runtime configuration

- **Grade:** C — confirmed in grilling rounds 4 and 5
- **Evidence:** `00-grilling-decision-log.md` §§9, 20, 27
- **Status:** accepted

## Decision

Artifact types, import handlers, exporters, themes, layouts, generation prompts, models, roles, limits and product settings are configuration. Configuration is edited at runtime through an admin interface, is versioned, and is validated with Zod on read.

## Consequences

Code provides registries, validators and adapters and reads type IDs, labels, handlers, exporters and limits from configuration. Publishing runtime settings needs no application redeploy. Running jobs and retries of unfinished work use the published settings version recorded when the job started. [Configuration reference](../03-spec/config-reference.md)
