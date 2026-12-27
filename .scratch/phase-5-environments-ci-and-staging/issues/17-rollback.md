# 17. Restore a compatible release and redeploy

Status: ready-for-human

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

### 2026-12-26 — Rebased onto ticket 14's exported schemas

**Merged `t3/manual-release-gate-smoke` (through c7477bb) into `t3/implement-rollback-safety`. Not merged into `stage`, not pushed. No box is ticked.**

- The copied identity, identities and predecessor schemas are gone. Rollback imports `releaseIdentitySchema` from `@acme/config`, `releasePredecessorSchema` from `tooling/release/predecessor.ts`, and `SmokeReport`, `SmokeFinding` and `ReleaseIdentities` from `tooling/release/smoke.ts`. The `share` surface is now `guest`.
- `decideRollback` takes the `SmokeReport` that `parseSmokeReport` returns. It reverts only when every finding blames the release: `isolation`, `admin-route`, `redirect`, `cache`, `indexing`, `asset`, or `status` below 500. A finding that is `unreachable`, `https` or `identity`, or a `status` of 500 or more, makes the failure ambiguous, so promotion stops. This applies decision Q34–Q37. The mapping is documented at `smokeOutcomeSchema`. A report for another release stops as `unmatched-smoke`, and a candidate that is not a revision stops first as `invalid-candidate`. `provider_outage` is gone: an outage shows up as `unreachable` or as a 5xx `status`, and both are ambiguous.
- Every stop reason, evidence result, activation outcome and step failure is kebab-case, and `tooling/release/reasons.test.ts` enforces it.
- A contract test reads a record written by `writeReleasePredecessor` and a report from `parseSmokeReport`, and checks that `decideRollback` accepts both.
- Review fixes: evidence for a candidate that is not a revision is still written, with `candidate: null`. Redeploying such a candidate stops before any provider call. A revert stops at the first target that fails to activate and records the later targets as `skipped`.

### 2026-12-26 — Rehearsal step 1 cannot inject a working fault yet

Step 1 of the [Rollback rehearsal](../../../docs/testing.md#rollback-rehearsal) asks for a controlled failure kept outside the candidate's build, so that the same revision can be redeployed later. Neither placement works. A fault outside the build, such as a Cloudflare rule or a Render setting, also hits the predecessor, so the restore fails smoke and stops as `restore-failed`. A fault inside the build comes back when the candidate is redeployed. The ticket that builds the live Cloudflare and Render adapters must decide how to inject a fault that only the candidate serves and that redeploy can remove, and then update step 1. Until then, the rehearsal cannot show a successful revert followed by a clean redeploy.

### 2026-12-26 — Re-review follow-ups

**Merged `t3/manual-release-gate-smoke` at 323fcf0, which brings in the `RELEASE_IDENTITY` fix. Not merged into `stage`, not pushed.**

- Tests now cover `status` findings at 500 (stop) and 499 (revert), so the 5xx boundary is pinned. The 5xx stop rule stays for Phase 5. [Q55](../decisions.md#open-questions) is open for Phase 15.
- `recover` parses `before` with `versionStateSchema`. A malformed value stops as `invalid-versions` before any provider call and still writes sanitized evidence.
- `deploy` compares the restore or redeploy smoke report's `candidate` with the release it just activated. A mismatch records an `unmatched-smoke` step failure, so the restore or redeploy fails.
- `createSteps` and the executor take an injected `RollbackLog`, the `warn(fields, message)` of an `@acme/logger` instance. Every caught failure is logged by step, target, attempt and failure kind. The operator command that will pass `createLogger()` is not built yet. Importing `@acme/logger` from `tooling/` needs a root `workspace:*` entry and a lockfile change, which need approval first.
- The executor takes an injected `runId` generator. Each evidence file carries the ID in its name and body, so reruns in the same millisecond keep separate files.

### 2026-12-27 — Rollback logs through @acme/logger

The root workspace now links `@acme/logger` (`workspace:*`). The lockfile change only adds that link. `createLoggedRollbackExecutor` in `tooling/release/rollback-executor.ts` builds the executor with a real `createLogger()`, so the operator command can call it once it exists. The injected `RollbackLog` seam stays. `pnpm deps:check` allows `tooling` to import `@acme/logger` by name.
