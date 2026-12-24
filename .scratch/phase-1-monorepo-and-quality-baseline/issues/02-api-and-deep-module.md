# Fastify liveness and package boundaries

Status: done

Blocked by: 01.

Make the built Fastify API serve the exact liveness response. Add the requested `packages/example` template with a root entry, private implementation and public behavior test. Exercise the package boundary with clean and deliberately forbidden imports (T05–T06, T11–T13).

See the [Phase 1 spec](../spec.md#phase-1--monorepo-and-quality-baseline) for the implementation contracts and requirement-to-test matrix.

## Comments

- **2026-12-19 (Ticket 02 fixes & boundary coverage):**
  - Updated `apps/api/package.json` `build` script to bundle `@acme/logger` and `@acme/local-stack` (plus transitive `pino` with a `createRequire` ESM banner, since `pino` is not a direct dependency of `@acme/api` under pnpm isolation) while keeping `fastify` and `zod` external. Verified `apps/api/dist/index.mjs` has no `@acme/*` or `*.ts` imports, serves `200` `{"status":"ok"}` (`application/json; charset=utf-8`) on `/healthz`, and exits `1` with a pino error log on invalid `PORT`.
  - Wrapped `await api.close()` in `apps/api/src/index.ts` startup `catch` block with `try/catch` logging `"API shutdown failed"` while keeping `process.exitCode = 1`, and added a regression test in `apps/api/src/index.test.ts` (`failListen` + `failClose: true`).
  - Replaced stale `stripe` with `dodopayments` in `.dependency-cruiser.cjs` `nodeOnly` rule.
  - Expanded `.dependency-cruiser.test.ts` to verify `api-to-browser`, `production-to-dev-dependency`, `workspace-package-name-across-packages`, `dodopayments` in `browser-to-node`, and `unresolved-site-content` (confirming `astro:content` is allowed only in `apps/site/src/content.config.ts`).
