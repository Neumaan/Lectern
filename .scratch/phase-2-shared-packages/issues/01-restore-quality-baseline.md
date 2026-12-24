# 01: Restore the quality baseline

Status: done

**What to build:** Make the existing root checks usable before Phase 2 changes land.

**Blocked by:** None (can start immediately)

## Acceptance criteria

- [x] Reproduce and record the prototype line-limit failures and the Astro declaration baseline.
- [x] Resolve prototype line-limit violations with a disposition that preserves the accepted design reference. Record which artifacts were kept or archived.
- [x] Run pnpm check, pnpm knip, pnpm dup and pnpm deps:check successfully with the existing thresholds and type-checking settings. Record the commands and results.

[Phase 2 spec](../spec.md#phase-2-shared-packages)

## Comments

- 2026-12-20: The prototype line-limit violations no longer reproduce on `stage`. `pnpm quality` exits `0` with `67` checked files and no A3 or A4 diagnostics. The accepted design references remain in `docs/archive/original-references/`.
- 2026-12-20: The Astro declaration baseline reproduced under Node.js `26.15.1` and pnpm `12.29.0`: `apps/site` reported `76` upstream errors inside `node_modules` (`astro@7.5.2`, `@astrojs/starlight@0.43.3`, `rehype-expressive-code@0.44.4`, `unstorage@1.17.6`) with `0` first-party errors.
- 2026-12-20: The owner approved `skipLibCheck: true` for `apps/site/tsconfig.json` only. All other projects retain `skipLibCheck: false`. `pnpm typecheck` now exits `0`.
- 2026-12-20: Verified with Node.js `26.15.1`: `pnpm check` exits `0` (`34` test files, `190` tests, `7` ast-grep fixture tests), `pnpm knip` exits `0`, `pnpm dup` exits `0`, `pnpm deps:check` exits `0`.
