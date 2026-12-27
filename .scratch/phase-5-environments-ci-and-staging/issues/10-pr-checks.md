# 10. Verify a pull request without hosted secrets

Status: ready-for-human

**What to build** — A reviewer sees reproducible required results on an ordinary PR and a rejected invalid promotion.

**Blocked by** — None (can start immediately)

[Phase 5 · Checks and promotion](../spec.md#checks-and-promotion) · [Decisions](../decisions.md)

- [ ] Obtain human review for protected workflow changes. Run the PR matrix from the spec on Linux, including a built browser smoke and compatible data tests. Add Workers coverage as bindings land.
- [ ] Demonstrate that a failing required check blocks the release decision and that promotion accepts only the same repository’s stage branch. Document the GitHub Free enforcement limitation.
- [ ] Prove the job uses no live provider credentials or hosted Neon and reports the exact revision. Keep full local mutation and diff coverage evidence in the promotion procedure.

## Comments

### 2026-12-25 — PR matrix drafted, awaiting human review and a hosted run

**Drafted on branch `t3/draft-pr-checks` (not merged, not pushed).**

- `.github/workflows/complexity.yml` (protected, needs human review): every job now checks out the pull request head SHA instead of the merge commit. New Linux jobs are **Unit and data tests** (`pnpm test:quality`: Vitest, PGlite data tests and ast-grep rule tests) and **Built browser smoke** (`pnpm test:e2e` with `APP_ENVIRONMENT=ci` after `playwright install --with-deps chromium`; includes the Astro Worker cache checks). **Required checks** runs with `always()` and passes only when **Promotion branch**, **Source quality**, the test job and the browser job all succeeded. The **Promotion branch** step is unchanged, so `tooling/security/promotion.test.ts` still covers it.
- `tooling/ci/pr-checks.ts`: `revision` fails when the checked-out commit is not the PR head, and records the tested revision in the job summary. `offline` fails, listing names only, when the job environment holds provider settings, `AUTH_MODE`, `READINESS_TOKEN`, a hosted `APP_ENVIRONMENT` or a `neon.tech` value. `verdict` blocks on any failed, cancelled or skipped required job. Tests: `tooling/ci/pr-checks.test.ts`, `pr-checks-cli.test.ts` and `pr-workflow.test.ts`. The last asserts that no workflow uses `secrets.` or `environment:`, every job runs on `ubuntu-latest` with a timeout, and the required verdict depends on every other job.
- `docs/testing.md#pull-request-checks` covers the matrix, the offline guarantee, the GitHub Free enforcement limitation with the owner's pre-merge checklist, and the local Stryker and diff-coverage evidence that promotion requires.

**Verified locally on Windows (Node 26.15.1, pnpm 12.29.0).**

- Each new test failed before its implementation. A mutation that removed the empty-set guard was caught.
- `pnpm workflows:check` passed (actionlint 1.7.12, zizmor 1.33.1 strict, no findings), and `pnpm test:security` passed 2/2. The Windows builds of the pinned tools were checksum-verified and kept outside the repo. The workflow also parses as strict YAML.
- `APP_ENVIRONMENT=ci pnpm test:e2e` passed 37/37 with the offline guard clean. `pnpm dup`, `pnpm deps:check` and `pnpm knip` passed; Knip needed `KNIP_DISABLE_RAW_TRANSFER=1` because of the known Windows crash. After merging `stage` (`97f01e2`, already contained), `pnpm check` hit load timeouts in two full runs: three tests across `apps/web/src/workspace-screen.test.tsx` and `apps/api/src/probes.test.ts`, then `apps/web/src/main.test.tsx`. These files are unchanged, and each passed when rerun alone. The formatting, lint, dependency and quality steps passed in both runs. `pnpm typecheck` passed. A `pnpm test:quality` rerun passed 639/639 Vitest tests in 211 files and 7/7 ast-grep suites.

**Not done here.**

- Human review of the protected workflow change.
- A hosted GitHub run that proves the Linux jobs pass, the summaries name the head SHA, a deliberately failing job turns **Required checks** red, and a promotion from a non-`stage` or fork head is rejected.
- Workers binding tests beyond the Astro Worker cache checks; add them as bindings land.
- Ticket 11 owns Postgres 18, Schemathesis and the OpenAPI baseline comparison.
- A production-profile `pnpm build` in CI, which needs hosted origins.
- Uploading Playwright traces on failure, which needs a reviewed pin of `actions/upload-artifact`.

The repository uses SHA-256 object IDs. The revision check accepts 40- and 64-character IDs, but the hosted run must confirm what GitHub reports.

On 2026-12-25, the project owner approved the workflow change, and it was merged into `stage` at `511e032`. On the merged tree, `pnpm check` (673 tests), `pnpm knip`, `pnpm dup`, `pnpm deps:check` and `APP_ENVIRONMENT=ci pnpm test:e2e` (37 passed) passed locally. `pnpm workflows:check` did not run, because actionlint and zizmor are not installed here. The boxes stay open until a real GitHub run shows the new jobs passing, a failing job blocking **Required checks**, and promotion to `main` being rejected from any branch other than `stage`.
