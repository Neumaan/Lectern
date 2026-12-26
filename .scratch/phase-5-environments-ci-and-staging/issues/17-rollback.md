# 17. Restore a compatible release and redeploy

Status: ready-for-agent

**What to build** — The operator can recover all application surfaces after a candidate regression without losing data or settings.

**Blocked by** — [14 Deploy a checked revision across staging](14-manual-release.md)

[Phase 5 · Release and recovery](../spec.md#release-and-recovery) · [Decisions](../decisions.md)

- [ ] Establish two identifiable compatible staging releases. Exercise a controlled candidate failure and verify automatic rollback of both Workers surfaces and Render, followed by smoke.
- [ ] Compare applied migration versions and active settings versions before and after restoration. Neither may regress. Redeploy the intended candidate and verify matching identities.
- [ ] Prove an ambiguous failure, missing predecessor or failed restore stops promotion and retains sanitized evidence. Coordinate the rehearsal outside the idle-compute window.

## Comments

### 2026-12-26 — Rollback decision and executor built offline, awaiting live adapters and a staging rehearsal

**Committed on branch `t3/implement-rollback-safety` (not merged, not pushed). No box is ticked: each one needs live staging.**

- `tooling/release/rollback.ts`: `decideRollback` takes the attributed smoke outcome, ticket 14's predecessor file contents, and the migration and settings versions before and after the candidate. It returns `proceed`, `revert` (the site Worker, which also serves the share hostname, the workspace Worker and the Render API, to the recorded release) or `stop` with a reason: `ambiguous_failure`, `provider_outage`, `missing_predecessor`, `invalid_predecessor`, `incompatible_predecessor`, `versions_unavailable`, `version_regressed`, `restore_failed` or `candidate_reverted`. Called again with the restore observation, it accepts the revert only when smoke passes, all four hostnames report the predecessor and no version went back. A restore it did not decide is `restore_failed`, so recovery cannot loop.
- The predecessor record is validated with the same schema that ticket 14 defines on `t3/manual-release-gate-smoke` (`tooling/release/predecessor.ts`): `schemaVersion: 1`, `candidate`, `recordedAt`, and `status: "available"` with `release` or `status: "none"` with `reason`. The identity regex matches `releaseIdentitySchema` from `packages/config/lib/release.ts`. The record must name this candidate as `candidate`, and its `release` must differ from it. After ticket 14 merges, replace the local schema with an exported one from `predecessor.ts`. The record has no deployment IDs, so the adapters activate by revision.
- `tooling/release/rollback-steps.ts`: every activation, smoke run and version read has a deadline from a zod-validated policy (`activationTimeoutMs`, `activationAttempts`, `smokeTimeoutMs`, `versionsTimeoutMs`). Only activation, which is idempotent, is retried. Failures become typed entries without the provider's message.
- `tooling/release/rollback-executor.ts`: `recover` reads versions, decides, reverts at most once, repeats smoke and writes evidence. `redeploy` serves the candidate again and verifies identities and versions. It never reverts. `tooling/release/rollback-evidence.ts` writes one new file per run with a strict schema, so hosts, tokens and messages are refused.
- `tests/fakes/release-providers.ts`: the approved Cloudflare, Render, smoke and version fakes, with scripted errors, hangs and malformed replies.
- `docs/testing.md#rollback-rehearsal`: the live runbook, scheduled outside the ticket 16 idle-compute window.

**Verified locally on Windows.** Each test file failed before its module. Disabling the version-regression guard makes the fast-check property fail with a counterexample. Offline tests prove that an ambiguous failure, a provider outage, a missing, `none` or invalid predecessor, a refused activation and a restore that fails smoke all stop promotion with a sanitized evidence file, and that a successful revert leaves every version in place. `pnpm format:check`, `pnpm lint`, `pnpm quality`, `pnpm typecheck`, `pnpm knip`, `pnpm dup` and `pnpm deps:check` pass. The full Vitest run used `--maxWorkers=2`. Six unrelated files timed out under host memory pressure and then passed when rerun alone.

**Needs live staging.** Live Cloudflare and Render adapters, a smoke adapter that maps ticket 14's `SmokeReport` to an attributed outcome, a version reader over Neon and the settings copy, and the operator command that wires them in. Then the rehearsal with two identifiable releases: automatic revert of all three targets, before and after version comparison, candidate redeploy with matching identities, and the stop cases on staging.
