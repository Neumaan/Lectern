# Product documentation

The first release is a chat-driven SaaS for creating and editing Slides. Docs, Sheets, Markdown and a standalone PDF offering are deferred. The product name is runtime configuration.

Start with the [Phase 1 implementation status](03-spec/phase-1-monorepo-and-quality-baseline.md#implementation-status) for the workspace and its available commands. The [verification spec](03-spec/testing.md) records verification evidence and the launch checks.

## How to read this documentation

1. `01-decisions/` is the register of graded decisions. It is the source of truth.
2. `02-adr/` explains why the architectural decisions were made.
3. `03-spec/` is the specification derived only from those decisions.
4. `04-evidence/registry.md` indexes the research files. Research is evidence, never authority.

## Rules

- A decision is written only with a grade: **A** verified by execution, **B** verified by a primary source, **C** confirmed by a grilling decision.
- Assumptions live in `assumptions/` at the repository root and are never cited by `03-spec/`.
- The runtime is config-driven: artifact types, handlers, exporters, themes, layouts, prompts, models, roles and limits are configuration, edited at runtime, validated on read.
- Rendering runs in the user's browser wherever possible. The existing converter service is used for the server-side jobs that need it.
- Two processes exist: the main application and the converter. This documentation specifies the main application.

## Navigation

| Area | Purpose |
|---|---|
| [Decisions](01-decisions/README.md) | Graded decision register |
| [ADRs](02-adr/README.md) | Architecture decision records |
| [Specification](03-spec/README.md) | Product and system specification |
| [Phase 1](03-spec/phase-1-monorepo-and-quality-baseline.md) | Monorepo, developer workflow and quality baseline |
| [V1 features](feature.md) | Launch scope, deferred features and open decisions |
| [Page map](03-spec/page-map.md) | Confirmed artifact URL patterns and proposed screen routes |
| [Tech stack detail](03-spec/tech-stack.md) | Per-layer mechanics from the graded stack |
| [Evidence](04-evidence/registry.md) | Hashed index of research files |
