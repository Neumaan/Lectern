# D-032 — Quality gates, guardrails and strictness

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** Decision log §§13, 22, 27, [§30](../00-grilling-decision-log.md#30-phase-1-monorepo-and-quality-baseline) and [§32](../00-grilling-decision-log.md#32-phase-2-shared-packages), plus the techstack research set
- **Status:** accepted

## Decision

Required checks are `pnpm check`, `pnpm knip`, `pnpm dup` and `pnpm deps:check`. Use `dependency-cruiser` for boundaries, `knip` for dead code and dependencies, `ast-grep` for banned patterns such as direct `fetch` and application-generated UUIDs, `jscpd` for duplication and `syncpack` for one version per dependency. Husky, lint-staged and commitlint guard commits. Run gitleaks and OSV-Scanner in pre-commit and CI. Infisical syncs secrets and `@t3-oss/env-core` with Zod validates environment variables.

Tests use Vitest, Testing Library, fast-check property tests, real Postgres integration tests, and Playwright against the real stack. Stryker uses Vitest to test mutations across all first-party apps and packages and follows existing threshold governance. Run the Phase 1 test suites locally. Export fidelity is checked with pdf.js and pixelmatch in CI only. TypeScript enables strict flags including `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax` and `erasableSyntaxOnly`. Expected failures use typed `Result` values through better-result. Every external boundary is parsed with Zod.

## Consequences

Run full Stryker and diff branch coverage on the developer's machine and attach the results to the pull request. CI runs fast static checks and verifies that promotion to `main` comes from `stage`. Local commits use the existing hooks. [Phase 1 branch and merge policy](../03-spec/phase-1-monorepo-and-quality-baseline.md#branch-and-merge-policy)

Run the [complexity and size checks](../03-spec/phase-1-monorepo-and-quality-baseline.md#complexity-and-size) across the first-party codebase before push and in required pull request CI.

Husky runs hooks locally on developer laptops, with lint-staged and commitlint. TypeScript 7 enables `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noPropertyAccessFromIndexSignature`, `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax`, `isolatedModules` and `erasableSyntaxOnly`. Dependency review is based on maintenance, licensing, security, compatibility, documentation and fit. GitHub star counts play no role in adoption decisions.

No `any`, no inline lint suppression without a linked issue, no skipped tests and no snapshot refresh without review. Quality thresholds are not edited to make a check pass. Mutation and duplication scores are reported, not weakened.
