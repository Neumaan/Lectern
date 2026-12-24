# Public home and help

Status: done

Blocked by: 01.

Build HTML-first Astro and Starlight pages for `/` and `/help`. Give both routes meaningful headings, titles and accessible navigation across the baseline surfaces (T04, T10, T27).

See the [Phase 1 spec](../spec.md#phase-1--monorepo-and-quality-baseline) for the implementation contracts and requirement-to-test matrix.

## Comments

- 2026-12-19: Tightened `PUBLIC_WORKSPACE_URL` validation in `apps/site/astro.config.mjs` to share `z.url({ protocol: /^https?$/u })` with `PUBLIC_SITE_ORIGIN` (wrapped with `z.object({ PUBLIC_WORKSPACE_URL: httpUrl })` so errors name `PUBLIC_WORKSPACE_URL`), while keeping Astro's `env.schema.PUBLIC_WORKSPACE_URL` contract intact for `astro:env/server`. Added positive and negative tests in `apps/site/astro.config.test.mjs` for `https://slides.example/app`, `xhttp://slides.example`, `httpsfoo://slides.example`, `ftp://slides.example`, and `javascript:alert(1)`.
- 2026-12-19: Replaced the inline `vi.mock("astro:content", ...)` factory in `apps/site/src/content.config.test.ts` with an approved third-party boundary fake at `test/fakes/astro-content.ts` (plus `test/fakes/astro-content.test.ts` to satisfy `tooling/test-policy.ts` rule `F1`), keeping `content.config.test.ts` available for direct Vitest/coverage/mutation runs alongside the real Astro build test in `content.config.test.mjs`.
- 2026-12-19: Verified with `vitest` (4 files, 12 tests passed), `pnpm --filter @slides/site build` (3 pages built), `node tooling/test-policy.ts`, `oxfmt --check`, `oxlint --type-aware --deny-warnings`, `depcruise`, `knip`, `ast-grep scan`, `jscpd --threshold 0`, and complexity analyzers (all exit 0). `tsc -b apps/site/tsconfig.json` reported zero errors in `apps/site/` or `test/fakes/`; remaining errors are pre-existing declaration diagnostics inside `node_modules/.pnpm/` under `skipLibCheck: false`.
- 2026-12-19: Follow-up note for root config maintainers (not edited here): root `package.json` (`format`, `lint`, `lint:boundaries`, `dup`) and `tsconfig.json` currently scan `tests/` rather than `test/`. Consider including `test` in those root scripts/configs if `test/fakes/` is kept as the canonical fake location.
