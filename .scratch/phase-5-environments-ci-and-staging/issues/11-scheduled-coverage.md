# 11. Select compatibility and nightly tests

Status: ready-for-agent

**What to build** — A maintainer can run compatibility checks on risky changes, recover a missed nightly and trigger either suite manually.

**Blocked by** — [10 Verify a pull request without hosted secrets](10-pr-checks.md)

[Phase 5 · Checks and promotion](../spec.md#checks-and-promotion) · [Decisions](../decisions.md)

- [ ] Obtain human workflow review. Demonstrate selection for every database-sensitive class, API-only changes, combined changes and unrelated changes. Verify generated OpenAPI against the reviewed baseline.
- [x] Run real Postgres 18 isolation and Schemathesis against a disposable stack. Run both with full browser, Lighthouse and accessibility checks nightly at 02:00 Asia/Kolkata.
- [x] Use controlled history and time to prove only successful unchanged nightlies skip. Failed, cancelled and incomplete runs retry. Manual requests override skipping.

## Comments

### 2026-12-25 — Selection, nightly plan and OpenAPI baseline drafted, awaiting human review and a hosted run

**Committed on branch `t3/scheduled-coverage-checks` (not merged, not pushed).**

- `tooling/ci/change-selection.ts` sorts changed files into the database-sensitive classes from the spec: migration, database code, test infrastructure, database dependency, configuration, tenant isolation and persistence. It also flags API changes. `node tooling/ci/pr-checks.ts select` diffs the pull request head against its merge base, reads deleted files from the base, writes each reason to the job summary and sets `postgres=true|false` as a step output. Markdown never selects a suite. Content rules are textual, so a test that quotes `@acme/db` or a database URL also selects Postgres. That errs toward running it.
- `tooling/ci/nightly.ts` and `node tooling/ci/pr-checks.ts nightly` decide from this workflow's run history whether the scheduled nightly may skip the revision. Only an earlier completed, successful `schedule` or `workflow_dispatch` run of the same commit skips it. Failed, cancelled, timed-out, startup-failure, queued and in-progress runs, other revisions, other events and the current run do not. `workflow_dispatch` always runs. An injected clock names the Asia/Kolkata nightly the run belongs to.
- `tooling/openapi/baseline.ts` and `baseline.test.ts` compare the generated internal contract with `docs/api/openapi-internal-baseline.json`. They list each added, removed or changed operation and component, and they run in every `pnpm check` and pull request. Against the Phase 4 baseline, the current contract differs only by `added GET /private/session`, `added POST /private/session/exchange` and `added components.securitySchemes.WorkspaceSession`. The new baseline records that contract and needs review. It reports differences but does not grade them as breaking. That needs oasdiff, which is not pinned.
- Protected workflow drafts that need human review: `.github/workflows/complexity.yml` gains **Compatibility checks**. It always runs and joins **Required checks**. Its Postgres 18 steps (`pnpm db:up --wait`, `pnpm db:squawk`, `pnpm db:verify:pg`) run only when selection says so. The new `.github/workflows/nightly.yml` runs on cron `30 20 * * *` (02:00 Asia/Kolkata) and on `workflow_dispatch`. Its plan job uses `actions: read` and the job token to call `gh api …/actions/workflows/nightly.yml/runs?head_sha=…` with a 60-second timeout. The Postgres 18 plus OpenAPI baseline job and the browser job (`pnpm test:e2e` and `pnpm test:ui`: axe, Lighthouse and visual comparisons) run only when the plan says to. `tooling/ci/pr-workflow.test.ts` pins this structure and checks that the cron is 02:00 in Asia/Kolkata. `docs/testing.md#compatibility-and-nightly-checks` documents the classes and the nightly rules.

**Verified locally on Windows (Node 26.15.1, pnpm 12.29.0).**

- Each new test failed first, against a missing module, missing baseline file or missing workflow, and passed after the change. The unit tests cover each class, a deleted persistence file, API-only, combined and unrelated changes, and unrelated lockfile bumps. Nightly tests use a controlled history and clock.
- On this repository's history, `select` selected nothing for `715be95` (web only). For `cb72190` (Phase 4) it selected both suites and named the migration, database code, configuration, dependency, persistence and test infrastructure files.
- On a throwaway `postgres:18` (18.7) container initialized with `tooling/db/init-db.sql`, `pnpm db:squawk` found 0 issues in 5 files. `APP_PROFILE=local pnpm db:verify:pg` passed 4/4 with no database URLs set, as the drafted step runs it. `docker compose up` offers `--wait`. The workflows parse as strict YAML.
- `pnpm check`, `pnpm knip`, `pnpm dup` (0 clones), `pnpm deps:check` and `pnpm typecheck` passed. The built stack is unchanged, so `pnpm test:e2e` was not rerun. `pnpm workflows:check` did not run because actionlint and zizmor are not on PATH.

**Not done here.**

- The workflow drafts and their test and doc changes are left uncommitted in the worktree. The pre-commit hook runs actionlint and zizmor on `.github/workflows/*.yml`, neither is installed here, and hooks are not skipped. Commit them once the pinned tools are available.
- Human review of both workflow files and of the new OpenAPI baseline.
- A hosted run must show: a database-sensitive pull request starting Postgres 18 and an unrelated one recording "not selected"; the nightly firing at 20:30 UTC; a second scheduled run of an already passed commit skipping; a failed or cancelled one retrying; a manual dispatch running anyway; and GitHub returning this repository's object IDs in `head_sha`.
- Schemathesis on API changes and nightly. No Schemathesis version is pinned, and adding the pip package needs owner approval. The selection already reports API changes.
- `pnpm test:ui` visual comparisons need reviewed Linux captures. `tests/e2e/ui.e2e.ts-snapshots/` holds only Windows captures, so the first hosted nightly browser job will fail on them.

The third box is ticked: the controlled history and clock tests prove skip, retry and manual override. The first two need human review and hosted runs.

2026-12-25: The project owner approved the workflow drafts, and they were committed with the hook passing (`890cfb5`, `dcced23`), then merged into `stage` at `4ba9295`. On the merged tree, `pnpm workflows:check` passed (actionlint 1.7.12, zizmor 1.33.1 strict, no findings, 1 suppressed: `undocumented-permissions` on `actions: read` in `nightly.yml`, which shows only under the auditor persona). `pnpm check` (690 tests), `pnpm knip`, `pnpm dup` (0 clones) and `pnpm deps:check` also passed. The hosted-run boxes stay open.

### 2026-12-25 — Schemathesis 4.36.5 wired into both workflows, Dependabot held at `@swc/core` 1.16.2

**Committed on branch `t3/ci-schemathesis-swclock` (`f3f41e2`, `a3de8bc`). Not merged into `stage`, not pushed.** The project owner approved both protected changes on 2026-12-25.

- `select` now also sets `api=true|false`. When it is true, **Compatibility checks** installs Schemathesis, builds the API, starts it on `127.0.0.1:3000` with `APP_PROFILE=local`, and runs the internal contract. The nightly's **Postgres 18 and API contract** job runs the same steps on every planned revision. Each run uses 50 examples an operation, a five-second request timeout, deterministic generation and a 10-minute step timeout. It never targets a hosted service.
- The install is `pip install --require-hashes --only-binary :all: -r tooling/openapi/schemathesis/requirements.txt` into a venv. The lock was generated with the approved `uv pip compile … --python-version 3.12 --python-platform x86_64-manylinux_2_28 --generate-hashes --no-build` command. It holds 28 packages, including the vetted wheel hash `57c2b41f…1032`. It sits under `tooling/openapi/`, so a version bump counts as an API change and runs Schemathesis. `tooling/ci/pr-workflow.test.ts` and `tooling/openapi/schemathesis/requirements.test.ts` each failed before the change and pass now.
- The run has two exclusions. It skips `^/internal/`, because the built API never enables the operator harness, so those routes return 404. It also skips the `unsupported_method` check, because oRPC's `RPCHandler` answers GET, POST, PUT, DELETE, PATCH, TRACE and OPTIONS on `/rpc/workspace/*` with 200. That finding is pre-existing API behavior and needs an owner decision. Restricting the methods could affect the web client.
- `.github/dependabot.yml` ignores `@swc/core` versions above 1.16.2. A comment there cites swc#12442 and `docs/archive/research/stack-audit.md`. A workflow test ties the ignore to the `package.json` pin.

**Verified locally on Windows (Node 26.15.1, pnpm 12.29.0, Docker 29.10.1).**

- In a `python:3.12-slim` container (Python 3.12.16), the CI pip command installed all 28 hashed wheels and reported `schemathesis, version 4.36.5`. The CI Schemathesis command ran from that container against the built API: 7 of 12 operations selected, 151 generated, 151 passed, Coverage and Fuzzing passed, 0 failures, 1 warning. The warning is that `GET /private/session` and `POST /private/session/exchange` returned only 401, because the run has no session. The same command on Windows, from a scratch Windows lock of the same pin, gave the same counts.
- On `postgres:18` (18.7), `pnpm db:squawk` found 0 issues in 5 files and `APP_PROFILE=local pnpm db:verify:pg` passed 4/4.
- `pnpm check` passed (225 files, 693 tests). `pnpm knip`, `pnpm dup` (0 clones) and `pnpm deps:check` (no violations) also passed. `pnpm workflows:check` passed (actionlint 1.7.12, zizmor 1.33.1, no findings, 1 suppressed). Both tools were downloaded from their GitHub releases and matched their release digests.

**Not done here.**

- A hosted run must show an API-change pull request running Schemathesis and an unrelated one skipping it, and the nightly running it.
- The first box and the nightly browser job's Linux visual baselines are unchanged from the earlier comment.
- The `/rpc/workspace/*` method handling and Schemathesis coverage of the operator routes need owner decisions.

The second box is ticked: Postgres 18 isolation and Schemathesis are both wired against a disposable local stack and proven locally. Their hosted nightly runs are still unobserved.
