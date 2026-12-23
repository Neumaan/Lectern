# Product documentation

The first release is a chat-driven SaaS for creating and editing Slides. Docs, Sheets, Markdown and a standalone PDF offering are deferred. The product name is runtime configuration.

Start with the [spec plan](03-spec/spec-plan.md) for build order and ownership. Each detailed spec links to the screens, decisions and original grilling answers that govern its work. Use the [Phase 1 implementation status](03-spec/phase-1-monorepo-and-quality-baseline.md#implementation-status) for workspace commands and the [verification spec](03-spec/testing.md) for evidence and launch checks.

## How to read this documentation

1. The [grilling decision log](00-grilling-decision-log.md) records what was asked, what you approved, and which later answers refined earlier choices. Follow the question references in each spec to recover the original scope and constraints.
2. The [graded decision register](01-decisions/README.md) records the adopted decisions. The [ADRs](02-adr/README.md) explain the architectural choices and their consequences.
3. The [spec plan](03-spec/spec-plan.md) assigns requirements and acceptance gates. The [topic index](03-spec/README.md) leads to the detailed behavior, and the [page map](03-spec/page-map.md) records screen and route ownership.
4. The [evidence registry](04-evidence/registry.md) records the provenance of supporting research and checks. The [evidence grading decision](01-decisions/D-013-evidence-grading.md) defines what each grade means.

## Rules

- A decision is written only with a grade: **A** verified by execution, **B** verified by a primary source, **C** confirmed by a grilling decision.
- Assumptions live in `assumptions/` at the repository root and are never cited by `03-spec/`.
- The runtime is config-driven: artifact types, handlers, exporters, themes, layouts, prompts, models, roles and limits are configuration, edited at runtime, validated on read.
- Rendering runs in the user's browser wherever possible. The existing converter service is used for the server-side jobs that need it.
- Two processes exist: the main application and the converter. This documentation specifies the main application.

## Documentation inventory

The audit counted 81 Markdown files under `docs/`.

| Location | Files | Purpose |
|---|---:|---|
| `docs/` | 6 | This guide, the [grilling log](00-grilling-decision-log.md), the [V1 feature inventory](feature.md), [Authorship design rules](design.md), the [supplied stack catalog](finalstack.md), and the [audit of decisions that refine that catalog](decisions-not-in-finalstack.md). |
| `01-decisions/` | 36 | The [register](01-decisions/README.md) and 35 graded decisions. |
| `02-adr/` | 10 | The [ADR index](02-adr/README.md) and nine records of architectural rationale. |
| `03-spec/` | 20 | [Product and engineering specs](03-spec/README.md), including the build plan, page map, implementation contracts and verification rules. |
| `03-spec/references/` | 2 | The supplied [Notebench build plan](03-spec/references/FINAL.md) and [Slides design](03-spec/references/SLIDES.md) used in the reconciliation. [Grilling decisions on the supplied plans](00-grilling-decision-log.md#23-reconcile-the-notebench-build-plan-with-launch-decisions) |
| `04-evidence/` | 1 | The [research evidence registry](04-evidence/registry.md), including the [duplicate evidence rule](01-decisions/D-014-dedupe.md) and [archived stack evidence decision](01-decisions/D-034-out-of-scope-stack-evidence.md). |
| `agents/` | 3 | Contributor guidance for [domain terminology](agents/domain.md), the [local issue tracker](agents/issue-tracker.md) and [triage labels](agents/triage-labels.md). |
| `wiki/` | 3 | The [wiki index](wiki/index.md), local verification history and engineering notes. |
