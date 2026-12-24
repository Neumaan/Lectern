# Workspace and toolchain

Status: done

Blocked by: None.

Select and record the exact Node, pnpm, TypeScript and framework pins. Add the workspace graph, dependency metadata and root build tasks. Verify a frozen install and a deliberate manifest mismatch (T01–T02, T35).

See the [Phase 1 spec](../spec.md#phase-1--monorepo-and-quality-baseline) for the implementation contracts and requirement-to-test matrix.

## Comments

2026-12-19: Recorded owner approvals in `docs/archive/research/wiki/phase-1-quality.md` (Node.js `26.15.1` LTS over `26.15.0`, retaining `packages/example` per Ticket 02 / `packages/README.md` with noted tension against `P1-SCOPE-04` / Catalog §17, and tightening protected configs on `stage` for human review while keeping `skipLibCheck: false`). Tightened `.syncpackrc.json` with `strict: true` and exact-version enforcement across `overrides`, `pnpmOverrides`, and `resolutions`, and added `pnpm-workspace.yaml` to `turbo.json` `globalDependencies` (with red/green regression tests in `tooling/workspace.test.ts`). Updated `.scratch/phase-1-monorepo-and-quality-baseline/spec.md#phase-1-root-toolchain` to match. Root `package.json` and `tsconfig*.json` left untouched for coordinator/human review.
