# Phase 1 quality decisions

On 2026-12-17, the owner directed the Phase 1 implementation to retain strict third-party declaration checking and document the TypeScript 7 incompatibility in Astro and Starlight. The Phase 1 specification spells out the independent compiler requirements. [Strict compiler policy](../../../../.scratch/phase-1-monorepo-and-quality-baseline/spec.md#6-strict-compiler-formatter-and-lint-policy)

On 2026-12-17, the owner authorized preparation of protected configuration changes on `stage` for human review. Promotion and the closing review still require the evidence listed in the Phase 1 specification. [Completion and evidence](../../../../.scratch/phase-1-monorepo-and-quality-baseline/spec.md#13-completion-and-evidence-contracts)

On 2026-12-19, the owner approved the following Phase 1 workspace and configuration decisions:

- Stay on **Node.js `26.15.1` LTS** (latest stable LTS; `v27.x` is alpha) instead of the `26.15.0` target recorded in `spec.md` (`P1-WORK-02`). [Root toolchain](../../../../.scratch/phase-1-monorepo-and-quality-baseline/spec.md#phase-1-root-toolchain)
- Keep `packages/example` as the contributor template per Ticket 02 and [Package layout](../../../../packages/README.md), noting the tension with `spec.md` `P1-SCOPE-04` and Catalog §17. [Ticket 02](../../../../.scratch/phase-1-monorepo-and-quality-baseline/issues/02-api-and-deep-module.md#fastify-liveness-and-package-boundaries)
- Tighten protected configurations on `stage` for human review while retaining `skipLibCheck: false` across all TypeScript projects.

On 2026-12-20, the owner approved setting `skipLibCheck: true` in `apps/site/tsconfig.json` only, so `pnpm typecheck` exits `0` while every other TypeScript project keeps `skipLibCheck: false`. The `76` upstream Astro and Starlight declaration errors stay recorded as the G05 baseline. [Phase 2 ticket 01](../../../../.scratch/phase-2-shared-packages/issues/01-restore-quality-baseline.md#01-restore-the-quality-baseline)

[Phase 1 local verification](phase-1-local-verification.md)
