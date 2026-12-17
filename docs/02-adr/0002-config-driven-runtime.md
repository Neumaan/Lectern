# 0002 — Config-driven runtime

- **Context:** The product must change without a code change or redeploy. Artifact types, handlers, exporters, themes, layouts, prompts, models, roles and limits all vary.
- **Decision:** Store configuration in a versioned, Zod-validated form edited at runtime through an admin interface. Code supplies registries, validators and adapters; it contains no hard-coded type ids, labels, handlers or limits.
- **Consequences:** New artifact types, import handlers and exporters are configuration edits. Every read validates configuration. The known surface is listed in the config reference; its completeness grows as research is drilled.
- **Alternatives:** Compile-time constants were rejected because a change would require a redeploy. A schema fixed in code was rejected because it excludes new types.
- **Status:** accepted
- **Grade:** C
- **Evidence:** [D-009](../01-decisions/D-009-config-driven-runtime.md), [config-reference](../03-spec/config-reference.md)
