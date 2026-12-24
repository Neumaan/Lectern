# Lectern documentation

Start with the [roadmap](roadmap.md) for build order and release gates. Phases 0–4 are complete. Phase 5 design is agreed. Implementation and live verification remain open.

## Project references

- [Product](product.md) defines the launch scope and feature inventory. Use the [glossary](../GLOSSARY.md) for domain terms.
- [Architecture](architecture.md) describes system boundaries. [ADRs](adr/README.md) explain lasting architectural trade-offs.
- [Technology stack](tech-stack.md) lists adopted tools. [Design](design.md) covers the interface.
- [Testing](testing.md) covers verification and release evidence. [Contributor guidance](../AGENTS.md) covers commands, tickets and review.

## Phase records

Read the [Phase 5 scaffold](../.scratch/phase-5-environments-ci-and-staging/spec.md) and [decisions](../.scratch/phase-5-environments-ci-and-staging/decisions.md) for the current work. The [page map](../.scratch/phase-8-public-website-and-onboarding/spec.md#public-website-and-help) covers routes across phases.

The version-controlled `.scratch/` directory holds the working record for each phase. Record approvals and corrections in `decisions.md`. Keep behavior and acceptance criteria in `spec.md` and implementation tickets in `issues/`. Create records as needed. When several phases share a contract, link to the owning section. Update project references only when a decision affects the whole project.

| Phase | Requirements | Decisions |
|---|---|---|
| 0 | [Scope and readiness](../.scratch/phase-0-scope-and-readiness/spec.md) | [Decisions](../.scratch/phase-0-scope-and-readiness/decisions.md) |
| 1 | [Monorepo and quality baseline](../.scratch/phase-1-monorepo-and-quality-baseline/spec.md) | [Decisions](../.scratch/phase-1-monorepo-and-quality-baseline/decisions.md) |
| 2 | [Shared packages](../.scratch/phase-2-shared-packages/spec.md) | [Decisions](../.scratch/phase-2-shared-packages/decisions.md) |
| 3 | [Database and storage](../.scratch/phase-3-database-and-storage/spec.md) | [Decisions](../.scratch/phase-3-database-and-storage/decisions.md) |
| 4 | [Api foundation and runtime configuration](../.scratch/phase-4-api-foundation-and-runtime-configuration/spec.md) | [Decisions](../.scratch/phase-4-api-foundation-and-runtime-configuration/decisions.md) |
| 5 | [Environments CI and staging](../.scratch/phase-5-environments-ci-and-staging/spec.md) | [Decisions](../.scratch/phase-5-environments-ci-and-staging/decisions.md) |
| 6 | [Accounts and access](../.scratch/phase-6-accounts-and-access/spec.md) | [Decisions](../.scratch/phase-6-accounts-and-access/decisions.md) |
| 7 | [Billing and credits](../.scratch/phase-7-billing-and-credits/spec.md) | [Decisions](../.scratch/phase-7-billing-and-credits/decisions.md) |
| 8 | [Public website and onboarding](../.scratch/phase-8-public-website-and-onboarding/spec.md) | [Decisions](../.scratch/phase-8-public-website-and-onboarding/decisions.md) |
| 9 | [Chats artifacts and library](../.scratch/phase-9-chats-artifacts-and-library/spec.md) | [Decisions](../.scratch/phase-9-chats-artifacts-and-library/decisions.md) |
| 10 | [Sources themes and brand kits](../.scratch/phase-10-sources-themes-and-brand-kits/spec.md) | [Decisions](../.scratch/phase-10-sources-themes-and-brand-kits/decisions.md) |
| 11 | [Slide format and AI workflow](../.scratch/phase-11-slide-format-and-ai-workflow/spec.md) | [Decisions](../.scratch/phase-11-slide-format-and-ai-workflow/decisions.md) |
| 12 | [Editor presenter and fidelity](../.scratch/phase-12-editor-presenter-and-fidelity/spec.md) | [Decisions](../.scratch/phase-12-editor-presenter-and-fidelity/decisions.md) |
| 13 | [Exports publishing and comments](../.scratch/phase-13-exports-publishing-and-comments/spec.md) | [Decisions](../.scratch/phase-13-exports-publishing-and-comments/decisions.md) |
| 14 | [Privacy support and analytics](../.scratch/phase-14-privacy-support-and-analytics/spec.md) | [Decisions](../.scratch/phase-14-privacy-support-and-analytics/decisions.md) |
| 15 | [Launch readiness](../.scratch/phase-15-launch-readiness/spec.md) | [Decisions](../.scratch/phase-15-launch-readiness/decisions.md) |

## History and evidence

The [original discussions](archive/research/early-grilling.md) preserve cross-phase research and earlier answers. The [historical ID lookup](archive/research/decision-sources.md) links D-001 through D-035 to their phase records. Grades A, B and C mean execution evidence, primary source evidence and owner confirmation respectively. See the [evidence registry](archive/research/registry.md) and [original references](archive/original-references/topic-index.md) for provenance. Archived proposals and superseded answers do not override current phase decisions.
