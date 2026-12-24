> Historical reference. Use the [current guide](../../README.md) for ownership and the latest decisions.

# Product documentation

The first release is a chat-driven SaaS for creating and editing Slides. Docs, Sheets, Markdown and a standalone PDF offering are deferred. The product name is runtime configuration.

Start with the [spec plan](../../roadmap.md) for build order and ownership. Each detailed spec links to the screens, decisions and original grilling answers that govern its work. Use the [Phase 1 implementation status](../../../.scratch/phase-1-monorepo-and-quality-baseline/spec.md#implementation-status) for workspace commands and the [verification spec](../../testing.md) for evidence and launch checks.

## How to read this documentation

1. The [grilling decision log](../research/early-grilling.md) records what was asked, what you approved, and which later answers refined earlier choices. Follow the question references in each spec to recover the original scope and constraints.
2. The [graded decision register](../research/decision-sources.md) records the adopted decisions. The [ADRs](../../adr/README.md) explain the architectural choices and their consequences.
3. The [spec plan](../../roadmap.md) assigns requirements and acceptance gates. The [topic index](topic-index.md) leads to the detailed behavior, and the [page map](../../../.scratch/phase-8-public-website-and-onboarding/spec.md#lectern-page-map) records screen and route ownership.
4. The [evidence registry](../research/registry.md) records the provenance of supporting research and checks. The [evidence grading decision](../../../.scratch/phase-0-scope-and-readiness/decisions.md#d-013--evidence-grades-and-assumptions-are-separated) defines what each grade means.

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
| `docs/` | 6 | This guide, the [grilling log](../research/early-grilling.md), the [V1 feature inventory](../../product.md#slides-v1-features), [Authorship design rules](../../design.md), the [supplied stack catalog](finalstack.md), and the [audit of decisions that refine that catalog](../research/stack-audit.md). |
| `01-decisions/` | 36 | The [register](../research/decision-sources.md) and 35 graded decisions. |
| `02-adr/` | 10 | The [ADR index](../../adr/README.md) and nine records of architectural rationale. |
| `03-spec/` | 20 | [Product and engineering specs](topic-index.md), including the build plan, page map, implementation contracts and verification rules. |
| `03-spec/references/` | 2 | The supplied [Notebench build plan](FINAL.md) and [Slides design](SLIDES.md) used in the reconciliation. [Grilling decisions on the supplied plans](../research/early-grilling.md#23-reconcile-the-notebench-build-plan-with-launch-decisions) |
| `04-evidence/` | 1 | The [research evidence registry](../research/registry.md), including the [duplicate evidence rule](../../../.scratch/phase-0-scope-and-readiness/decisions.md#d-014--exact-duplicates-removed-by-hash) and [archived stack evidence decision](../../../.scratch/phase-0-scope-and-readiness/decisions.md#d-034--out-of-scope-stack-evidence). |
| `agents/` | 3 | Contributor guidance for [domain terminology](../../../AGENTS.md#domain-docs), the [local issue tracker](../../../AGENTS.md#issue-tracker) and [triage labels](../../../AGENTS.md#triage-labels). |
| `wiki/` | 3 | The [wiki index](../research/wiki/index.md), local verification history and engineering notes. |
