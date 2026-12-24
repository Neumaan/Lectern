# Phase 1 decisions

[Roadmap](../../docs/roadmap.md) · [Phase specification](spec.md)

## 30. Phase 1 monorepo and quality baseline

- Use native Windows and Linux for initial verification. Pin Node.js 26.15.0 LTS, pnpm 12.29.0, and TypeScript 7.0.2. Use TypeScript 7 as the sole typechecker and check thin Astro templates through the build and browser smoke. [Approved baseline](spec.md#approved-baseline)
- Smoke-test the public home and help pages, workspace shell and API process-status response. The project owner reviews the initial protected configuration. The pull request that completes Phase 1 must pass its full gate. [Phase 1 gate](../../docs/roadmap.md#phase-1-monorepo-and-quality-baseline)
- Promote the repository's `stage` branch to `main` through a pull request. Run the Phase 1 tests, full Stryker and diff coverage locally. Use GitHub Actions for fast source checks and promotion validation. [Branch and merge policy](spec.md#branch-and-merge-policy)
- Apply the agreed A, C and F rules. A6 reports a warning and blocks the check. The changed-file mutation score and changed-branch coverage each have a 90% minimum. Review surviving mutants, failing and passing test evidence, and changes to existing assertions in the pull request. [Complexity and size](spec.md#complexity-and-size) · [Dead code](spec.md#dead-code-and-leftovers) · [Tests](spec.md#tests)

## D-015 — Toolchain and hosting

- **Grade:** C — confirmed in grilling rounds 2 and 4
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §4 and §8.1
- **Status:** accepted

### Decision

TypeScript 7 is the sole compiler and typechecker. Local checks and CI use the same toolchain. Use explicit `.ts` extensions for internal TypeScript source imports and workspace package names across package boundaries. Keep TypeScript path aliases out of the workspace. Linting uses oxlint with `oxlint-tsgolint`. Formatting uses oxfmt. The frontends are Astro and Vite, hosted on Cloudflare. Hosted PostHog provides product analytics and flags.

### Consequences

Prettier is not used. Self-hosted analytics are not used. Tooling choices from the research set that were not graded are excluded.

## D-018 — Runtime languages

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §13; graded from `techstack.md`, `techstack (1).md`, `techstack (2).md`, `techstack (5).md`, `techstack (7).md`, `techstack (8).md`, `techstack-final.md`, `techstack-verified.md`
- **Status:** accepted

### Decision

Application code is TypeScript on Node.js 26 LTS. There is no Python runtime service. Python tooling (Ruff, basedpyright, pytest, FastAPI, uv) is removed from the product stack; D-015 is amended accordingly. TypeScript uses the native compiler settled in D-015.

### Consequences

The converter runs as a separate Go service per D-010 and D-016. Slides calls it for the sources assigned in the [import spec](../phase-10-sources-themes-and-brand-kits/spec.md#import).

## D-019 — Monorepo and package manager

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §13; techstack research set
- **Status:** accepted

### Decision

One pnpm workspace with Turborepo. Internal packages export raw `.ts` source with no build step; Node 26 strips types and Vite/Astro compile `.ts` natively. Docker images use `turbo prune --docker`. Apps import packages; packages never import apps. Root `packages/security` and `packages/errors` are written fresh, not copied from another project.

### Consequences

Use `apps/` for deployable applications and `packages/` for shared source. The main app uses the neutral internal directory `apps/web/`. Each package exposes one public root entry, with `lib/` and `tests/` kept private. Product branding comes from D-001.

No Nx, no separate package-manager lockfile, and no `tsdown` rebuild step for internal packages. `tsdown` is available only when a bundle is actually required.

## D-032 — Quality gates, guardrails and strictness

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** Decision log §§13, 22, 27, [§30](#30-phase-1-monorepo-and-quality-baseline) and [§32](../phase-2-shared-packages/decisions.md#32-phase-2-shared-packages), plus the techstack research set
- **Status:** accepted

### Decision

Required checks are `pnpm check`, `pnpm knip`, `pnpm dup` and `pnpm deps:check`. Use `dependency-cruiser` for boundaries, `knip` for dead code and dependencies, `ast-grep` for banned patterns such as direct `fetch` and application-generated UUIDs, `jscpd` for duplication and `syncpack` for one version per dependency. Husky, lint-staged and commitlint guard commits. Run gitleaks and OSV-Scanner in pre-commit and CI. Infisical syncs secrets and `@t3-oss/env-core` with Zod validates environment variables.

Tests use Vitest, Testing Library, fast-check property tests, real Postgres integration tests, and Playwright against the real stack. Stryker uses Vitest to test mutations across all first-party apps and packages and follows existing threshold governance. Run the Phase 1 test suites locally. Export fidelity is checked with pdf.js and pixelmatch in CI only. TypeScript enables strict flags including `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax` and `erasableSyntaxOnly`. Expected failures use typed `Result` values through better-result. Every external boundary is parsed with Zod.

### Consequences

Run full Stryker and diff branch coverage on the developer's machine and attach the results to the pull request. CI runs fast static checks and verifies that promotion to `main` comes from `stage`. Local commits use the existing hooks. [Phase 1 branch and merge policy](spec.md#branch-and-merge-policy)

Run the [complexity and size checks](spec.md#complexity-and-size) across the first-party codebase before push and in required pull request CI.

Husky runs hooks locally on developer laptops, with lint-staged and commitlint. TypeScript 7 enables `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noPropertyAccessFromIndexSignature`, `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax`, `isolatedModules` and `erasableSyntaxOnly`. Dependency review is based on maintenance, licensing, security, compatibility, documentation and fit. GitHub star counts play no role in adoption decisions.

No `any`, no inline lint suppression without a linked issue, no skipped tests and no snapshot refresh without review. Quality thresholds are not edited to make a check pass. Mutation and duplication scores are reported, not weakened.
