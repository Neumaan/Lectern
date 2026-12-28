# Phase 5 progress

On 2026-12-25, as of `slides@97f01e2` on `stage`, tickets 01 and 03–07 had verification comments recorded. Ticket 02 was `ready-for-human`: the operator recovery rehearsal needs the project owner, and ticket 12 stays blocked until it records a passing date and result. [Ticket 02](../../../../.scratch/phase-5-environments-ci-and-staging/issues/02-operator-recovery.md)

On 2026-12-25, `stage` was 16 commits ahead of `origin/stage` and none of them had been pushed.

On 2026-12-25, tickets 08, 09 and 10 had no blockers left, and each went to its own implementer subagent in a separate worktree. Ticket 10 changes `.github/**`, which is a protected path. Its branch waits for the owner's review before it is merged. Ticket 11 follows ticket 10. Ticket 13 needs tickets 08 and 12. Ticket 14 needs tickets 03, 04, 07, 09, 10, 11 and 13. [Phase 5 tickets](../../../../.scratch/phase-5-environments-ci-and-staging/issues/) · [Approved tester access](phase-5-approved-tester-access.md)

On 2026-12-25, ticket 09 was merged into `stage` at `slides@798edd7` with a fast-forward. The project owner approved the new fake `tests/fakes/r2-bucket-server.ts`, which stands in for R2 at the provider boundary. The owner also decided that the roughly 1,030-line change is split along its three commits (http, storage, tooling) when `stage` is promoted to `main`, instead of before it is merged. `pnpm knip` was not verified, and the last full `pnpm check` had two timeouts in files the change doesn't touch. Both are attributed to memory pressure. The staging exercise assumes `PUBLIC_SETTINGS_R2_*` variable names, which ticket 08 might change. [Ticket 09](../../../../.scratch/phase-5-environments-ci-and-staging/issues/09-private-objects.md)

On 2026-12-25, ticket 08 was merged into `stage` at `slides@7eb97d7`. `slides@0da0bab` removed the `export` from `FakeR2Bucket`, because knip had flagged it as unused. Ticket 08 left staging and production without durable settings storage, so public bootstrap returns the typed 503 there. The owner decided to add [ticket 19](../../../../.scratch/phase-5-environments-ci-and-staging/issues/19-settings-in-r2.md), which connects ticket 09's R2 adapter to ticket 08's public settings copy. Ticket 13 now waits for ticket 19 as well.

On 2026-12-25, the owner approved the ticket 10 workflow change to `.github/workflows/complexity.yml` without a line-by-line review and asked for it to be merged. A real GitHub run after a push is still the only proof of the new jobs. [Ticket 10](../../../../.scratch/phase-5-environments-ci-and-staging/issues/10-pr-checks.md)

On 2026-12-25, ticket 10 was merged into `stage` at `slides@511e032`. `slides@1e9ff9e` added `KNIP_DISABLE_RAW_TRANSFER=1` to the `pnpm knip` script, and from then on knip passed without setting the variable by hand. Ticket 11 then went to an implementer. It changes workflows as well, so its merge waits for the owner's review.

On 2026-12-25, `stage` was pushed to `origin/stage` at `slides@f5c3689` after the full pre-push hook passed. GitHub ran no checks, because the workflows trigger only on pull requests.

On 2026-12-25, ticket 11 was merged into local `stage` at `slides@4ba9295`, with the owner's approval of its workflow changes. Its changes are a **Compatibility checks** job in `complexity.yml` and a new `nightly.yml` that runs at 20:30 UTC and on manual dispatch. `pnpm workflows:check` passed with one suppressed zizmor finding, `undocumented-permissions` on `actions: read` in `nightly.yml`. The first nightly browser job is expected to fail, because `tests/e2e/ui.e2e.ts-snapshots/` has only Windows screenshots. Ticket 11 is about 800 lines and is split into three PRs when `stage` is promoted. [Ticket 11](../../../../.scratch/phase-5-environments-ci-and-staging/issues/11-scheduled-coverage.md)

On 2026-12-25, the owner approved Schemathesis 4.36.5. It is to be pinned through a hash-locked requirements file installed with `pip install --require-hashes --only-binary :all:`. The owner decided to leave oasdiff v1.46.0 out for now, so the OpenAPI check still requires an exact match with `docs/api/openapi-internal-baseline.json`. [Vetting report](t3-thread://v2/dd28be22-3cf9-462b-9626-399520ebcfde/thread:delegated-task:command%3Amcp%3Ae428ab46-a865-4d1c-bb29-10ce100762ac%3Adelegate-task%3A08aad388-ae98-4f02-9427-0bf078bb782e)

On 2026-12-25, `origin/stage` gained Dependabot PRs #2, #3 and #4 (`@swc/core`, `oxc-transform-react`, `fast-check`, tip `5ed7f5a`) after the push. Local `stage` was then 8 commits ahead and 6 behind.

On 2026-12-25, `slides@d1e26c1` merged the Dependabot bumps into local `stage`. `slides@50717ff` reverted only the `@swc/core` 1.16.31 bump. That version fails to load its native binding on the owner's Windows machine: its native cache rejects every folder on C:, because `C:\` grants Authenticated Users replacement rights (swc#12442, recorded in `docs/archive/research/stack-audit.md`). `fast-check` 4.11.0 and `oxc-transform-react` 0.163.0 were kept. The owner decided to add a Dependabot ignore rule for `@swc/core` above 1.16.2. `stage` was pushed to `origin/stage` at `slides@50717ff`.

On 2026-12-25, the owner approved merging `t3/ci-schemathesis-swclock`. It wires Schemathesis 4.36.5 into the Compatibility checks and nightly jobs and adds the Dependabot ignore for `@swc/core` above 1.16.2. The owner also asked for Python 3.12 to be pinned with `actions/setup-python`, because the hash lock targets CPython 3.12. Schemathesis found that `/rpc/workspace/*` returns 200 for every method, TRACE included. The owner decided to fix that in [ticket 20](../../../../.scratch/phase-5-environments-ci-and-staging/issues/20-rpc-methods.md) and to skip `unsupported_method` until then.

On 2026-12-25, the Schemathesis CI branch was merged into local `stage`, ending at `slides@46cc2ef`. It pins `actions/setup-python` v7.1.0 (`6d4fd22b20465ccc0f7354476588e8df7c9ca0e0`) to Python 3.12 in each job that installs the lock. After it, `pnpm check` (695 tests), knip, dup, deps:check and workflows:check passed. Ticket 11's second box was ticked. The hosted proof is still pending.

On 2026-12-25, ticket 19 was merged into local `stage` at `slides@0c1839c`. Public settings in staging and production use the R2 settings bucket through `PUBLIC_SETTINGS_R2_ENDPOINT`, `_BUCKET`, `_ACCESS_KEY_ID` and `_SECRET_ACCESS_KEY`, stored as `public-settings.json`. It is about 543 lines in two independent code commits, `b4fd69c` (storage) and `0f519f0` (API), split at promotion. Real R2's handling of unsigned conditional headers on presigned URLs is unverified, and a note on tickets 13 and 15 requires checking it live. The `Status:` line is not changed when a ticket is done, matching tickets 01 and 03–07, because the triage labels have no done state.

On 2026-12-25, the owner approved ticket 20. It was fast-forwarded into `stage` at `slides@bec1b67`. `/rpc/workspace/*` allows only GET, from the list `workspaceRpcMethods` that `@acme/api-contract` shares between server and client, and answers anything else with 405 and `Allow: GET`. Schemathesis's `unsupported_method` check was turned back on in both workflows. During the session, a broad `taskkill //F //IM node.exe` may have stopped node processes belonging to other sessions around 23:30. [Ticket 20](../../../../.scratch/phase-5-environments-ci-and-staging/issues/20-rpc-methods.md)

On 2026-12-26, the owner waived the recorded ticket 02 rehearsal and asked to start the later tickets. The repo records no real base domain, only `example.test` placeholders. Ticket 12–17 work that agents can do without provider credentials went to parallel implementers, each on its own branch. The live provider steps still need the owner's accounts and approval for any charges, per Q23.

On 2026-12-26, ticket 13's local part was committed on `t3/serialize-migrations` at `slides@8977646`. It added an advisory-locked migration session on one pinned connection, typed failures that keep the recorded versions consistent, sanitized output, and a `runtime-role` command. Offline checks passed with 728 tests. The Postgres 18 evidence tests were written but never ran, because Docker Desktop and WSL would not start under memory pressure. Before review, the branch must merge `stage` after WS-0 and move its lock keys into WS-0's `limits.ts` and `parseLimitsEnv`, which conflict. It must also run `pnpm db:verify:pg` on a throwaway container.

On 2026-12-26, a reviewer rejected tickets 14 and 17. Ticket 14 must export its predecessor schema and parser, type its smoke findings, rename `share` to `guest`, pass the migration result into the gate, and accept only commits on `stage`'s first-parent history. Ticket 17 must then rebase onto ticket 14 and import its schemas instead of copying them.

On 2026-12-26, ticket 14's review fixes ended at `slides@bdc5602`, and the owner approved its `.github/workflows/release.yml` for stage. The workflow takes `MIGRATION_RESULT` as an input, exposes smoke `qualified`/`report` as job outputs, and reads `RELEASE_GUEST_ORIGIN`. The owner has to rename the repo variable `RELEASE_SHARE_ORIGIN` to `RELEASE_GUEST_ORIGIN` when staging is set up.

On 2026-12-26, a reviewer rejected ticket 16 (`slides@92559e8`) for ADR 0011. `packages/config/lib/keep-awake.ts` held its own bounds and `z.coerce` reads. It used a hand-written HTTPS rule instead of `readEndpoint`/`isHosted`, and `worker.ts` hardcoded `maxAttempts: 1`. The settings move into `providers.ts`/`limits.ts`, and the branch merges `stage` first. The same review accepted `t3/pr-tooling-checks-hooks` (`slides@25dc71e`). The owner approved its protected `tests/tsconfig.json`, a 4-line extension of `tsconfig.playwright.json` that gives the commit hook Node types for test fakes. The branch totals 509 lines, so it splits at promotion into pr:size + hooks and check:changed.

On 2026-12-26, ticket 12 was merged into local `stage` at `slides@338d832`: 32 files, +2429/−16. The full check passed on the branch, with 790 tests, typecheck, format, knip, dup and ast-grep all green. The type-aware lint needed `GOMAXPROCS=1` and `--threads 1` to stay within the 8 GB host. Two Vitest files failed with "Cannot find module" read errors inside `node_modules`, and two workers crashed with 0xC0000409. All four files passed when rerun alone. Those failures came from memory pressure, not from the code. WS-1 (`t3/web-config-contract`, `slides@dd6dec3`) and WS-4 (`t3/inject-config-server-budgets`, `slides@a14d33c`) finished, and their reviews were started. The WS-4 review, the ticket 16 fix and the ticket 17 rebase then hit the 5-hour API limit, which resets at 20:20 IST.

On 2026-12-26, ticket 14 with `stage` merged in (`slides@c7477bb`) failed one test in the full check. Ticket 14 makes `RELEASE_IDENTITY` required for hosted builds, but ticket 12's staging definitions never supply it. A fix on the ticket 14 branch was started. Everything else passed: 859 tests, typecheck, knip and dup. `pnpm workflows:check` passed when run with the actionlint 1.7.12 and zizmor 1.33.1 binaries left in an earlier agent's scratchpad, checked against the release checksum.

On 2026-12-26, a reviewer rejected WS-4 (`slides@a14d33c`) for three reasons. It breaks `stage` after ticket 12: two TS2345 errors in `tooling/staging/secret-providers.ts`, and three fake tests call `safeFetch` with no deadline. The Clerk and R2 deadlines have no tests, so three mutants survived. It also clamps provider budgets to the process `HTTP_*` budget silently. The orchestrator decided to fail at startup instead of clamping, and to record the rule in `decisions.md` and ADR 0011.

On 2026-12-26, a reviewer rejected WS-1 (`slides@dd6dec3`) on two counts. The published `copy.titleTemplate` reaches only the sign-in page, because `main.tsx` and `workspace-page.tsx` never pass it. Sign-in can also show no method indefinitely: it waits for the content and feature reads, which have no deadline and show no status while waiting. Findings A1–A7, B4–B6 and the copy side of C8 were verified. The fix brief adds a limit for the shell-read deadline and injects the Clerk deadline that is hardcoded at 5000 ms in `packages/auth-browser/index.ts:25` (no audit finding covered it). It exports the code-length constant and adds a publish-driven e2e test.

On 2026-12-26, ticket 14's `RELEASE_IDENTITY` fix landed on its branch at `slides@323fcf0`.
- Render: `packages/config/lib/release.ts` falls back to Render's `RENDER_GIT_COMMIT`, and refuses to start if a hand-set `RELEASE_IDENTITY` disagrees with it.
- Workers: `deployArguments` adds `--var RELEASE:<sha>` from the deploy job's environment.
- No definition, inventory or synced secret holds an identity, and a test fails if one does.
- The future deploy job (tickets 15 and 17) must give the candidate to the site and workspace builds, deploy Render by `commitId`, and never set `RELEASE_IDENTITY` on the Render service.

On 2026-12-26, a re-review accepted ticket 17 at `slides@0223856`. It now imports ticket 14's schemas and maps smoke categories to revert or stop decisions in `tooling/release/rollback.ts:31-42`. Route, header, cache, indexing, asset and 4xx failures revert. Outages, HTTPS, identity and 5xx failures stop. The reviewer recommended keeping "5xx = stop" for Phase 5 and asking the owner before Phase 15 production whether a 5xx can be attributed to the candidate when the same surface reports the candidate's identity. Follow-ups were sent before merge:
- tests on the 500/499 boundary;
- parsing `before` at run time;
- matching the restore smoke to its release;
- logging inside the catches;
- unique evidence file names;
- the decisions.md question;
- a ticket comment about the runbook's fault-injection gap.

On 2026-12-26, ticket 16 was accepted at `slides@e194c86`. Its follow-ups ended at `slides@3546b81`: `keepAwake.maxAttempts` is typed as the literal 1, `/healthz` is pinned across `probes.ts`, `staging.json` and the Worker, and ADR 0011 now lists `keepAwake`. Ticket 17's follow-ups ended at `slides@ae747df`, adding 500/499 boundary tests, `invalid-versions`, restore-smoke matching, run-ID evidence names and Q55. Its rollback logger is injected but not wired to `@acme/logger` yet. Doing that needs a root `package.json` workspace entry, which the owner must approve.

On 2026-12-26, the first full-check rerun of ticket 14 at `slides@323fcf0` crashed because the host ran out of memory. Vitest and tsgo hit "out of memory" while three subagents were running, though no test assertion failed. It is being rerun with one Vitest worker and `--builders 1`.

On 2026-12-26, a re-review rejected WS-4 at `slides@2da4b55`.
- Removing `safeFetch`'s default deadline broke the four calls in `apps/site/src/components/RuntimeHead.astro:112-127`: the deadline becomes NaN, so every call fails, and tsc doesn't check `.astro` scripts.
- `parseOutboundEnv` checked every provider in every process.
- Merged with ticket 16, it refused the default `keepAwake` budget.

WS-4 was told to merge ticket 16's branch, to scope the check to the providers each process calls, and to mark D-036 as awaiting owner confirmation, because grade C requires the owner. WS-7 should add a guardrail for `safeFetch` callers in `.astro` files.

On 2026-12-26, ticket 14 was merged into local `stage` at `slides@ee4a988`: 42 files, +2073/−32. The full check passed on `slides@323fcf0`: 864 tests, typecheck, knip, dup, and `workflows:check` with actionlint and zizmor. It ran with one Vitest worker, `GOMAXPROCS=1` and `--builders 1`. `apps/api/src/runtime-settings-service.test.ts` crashed with 0xC0000409 during the suite and passed 6/6 when rerun alone.

On 2026-12-27, a third review rejected WS-4 at `slides@5947946`. Its branch fixes all work, and 17 of 18 mutants were killed. Once merged onto `stage`, though, it breaks ticket 14. WS-4 makes `maxAttempts` required in `safeFetch`, and `tooling/release/github.ts:53` passes none, so every release-gate GitHub request fails with `VALIDATION_ERROR` (25 tests). Ticket 16 conflicts with ticket 14 in `tooling/staging/definitions.ts`, and WS-4 already contains ticket 16. The order chosen:
1. Ticket 16 merges `stage` and resolves the conflict.
2. Ticket 16 lands.
3. WS-4 merges `stage`, gives the GitHub client a `maxAttempts` taken from config, and pins `maxAttempts: 1` for the site refresh (mutant R4 survived).

The T3 server restart on 2026-12-27 stopped the tooling branch's suite. It was rerun.

On 2026-12-27, the tooling branch was merged into local `stage` at `slides@5a6ce54` (15 files, +483/−31). Before the merge, the orchestrator added two small commits:
- `slides@2e63fb1` removes ticket 12's `/// <reference types="node" />` from `tests/fakes/secret-providers.ts`. It is now redundant with `tests/tsconfig.json`, and the `reference-directive` rule rejects it.
- `slides@a7c9da3` sets `vi.setConfig({ testTimeout: 30_000 })` in `tooling/ci/pr-checks-cli.test.ts`. Under load the 5 s default ran out before the file's 10 s spawn timeouts. A per-test timeout argument made oxfmt re-indent 320 lines, so it was replaced by the file-level setting (a 3-line diff).

The full check passed: 875 of 876 tests, plus the fixed test 7/7 on its own, lint, typecheck, knip, dup and `workflows:check`. The merged `AGENTS.md` allows `pnpm install --lockfile-only --offline` without asking, but only to add a `workspace:*` link to an existing repo package. That allowance covers wiring ticket 17's rollback logger to `@acme/logger`. `AGENTS.md`'s rule "Run `pnpm check` after every edit" was reworded to the owner's targeted-checks rule: `pnpm check:changed` and `tsc -b` while working, and the full `pnpm check` once per branch before merging into `stage`.

On 2026-12-27, ticket 16 merged `stage` (ticket 14) at `slides@f3e4512`. The keep-awake Worker deploy is explicitly excluded from `RELEASE`, because nothing in it reads a release identity. A `releasedApps` set and a test enforce this.

On 2026-12-27, a second review rejected WS-1 at `slides@695fff8`, for three reasons:
- It conflicts with ticket 14's `guardWorkspace(..., release)`.
- The browser Clerk deadline is not tested end to end: restoring the hardcoded 5000 ms still passes every test.
- With the browser offline at load, no sign-in method ever appears, because React Query pauses the query and the deadline timer starts inside it.

On 2026-12-27, ticket 16 was merged into local `stage` at `slides@399bddb` (24 files, +615/−27). The full check on `slides@c1251a2` passed: 906/906 tests, typecheck, lint, quality, `definitions.ts check`, knip and dup. `workflows:check` could not run because the actionlint and zizmor binaries in the old agent scratchpad had been cleaned up. Ticket 16 changes nothing under `.github`, and `stage`'s workflows had last passed that check when ticket 14 merged. WS-4 was sent to merge `stage`, give `tooling/release/github.ts` a `maxAttempts` read from config, and pin `maxAttempts: 1` for the site refresh.

On 2026-12-27, ticket 17 wired its rollback executor to `@acme/logger` at `slides@11d3ad9`. It added `createLoggedRollbackExecutor` and a root `"@acme/logger": "workspace:*"` link, which changes 3 lockfile lines. WS-1 reached `slides@924cd5d` and its third review started. That branch adds a fake, `tests/fakes/abort-timeouts.ts`, which may need owner approval.

On 2026-12-27, ticket 17 was merged into local `stage` at `slides@0031b20` (18 files, +1805). The full check on `slides@8408333` passed: 993/993 tests, typecheck, lint, quality, knip and dup. Not yet implemented: the live provider adapters, the operator command, and the fault injection for the rehearsal runbook. Q55, whether a 5xx can be attributed to the candidate, stays open until before Phase 15.

On 2026-12-27, WS-4 reached `slides@db76df5`. The release gate's GitHub reads now use the process HTTP budget, `limitsFor("http", parseLimitsEnv(env))`. They are GETs, so they retry. An invalid `HTTP_*` value exits with code 2. `RELEASE_REQUEST_TIMEOUT_MS` now bounds only the single-attempt surface probes. There is no `github` provider entry, because GitHub Actions refuses repository variables that start with `GITHUB_`. The orchestrator reviewed that diff directly rather than starting a fourth review. `stage` was merged into WS-4 at `slides@b854c1f`, and its full check started.

On 2026-12-27, WS-4 was merged into local `stage` at `slides@7e67f18`: 67 files, +1326/−343. On `slides@b854c1f`, the full check passed with 1040/1040 tests, typecheck, lint, quality, `definitions.ts check`, knip and dup. After `pnpm build:local`, the 29 covering e2e tests also passed: smoke, workspace-settings, playwright-setup, sign-in-session, workspace-access and sign-in. They include "publishes and rolls back settings in both built apps without rebuilding", which exercises the `RuntimeHead.astro` refresh that the second review had found broken.

On 2026-12-27, with only WS-1 left in review, three implementers started:
- Ticket 13 finishes on `t3/serialize-migrations`: it merges `stage`, moves its lock keys into `limitsFor`, and makes one attempt at the Postgres 18 tests in a throwaway container.
- WS-2 (site) starts on `t3/site-config-contract`.
- WS-3 (API) starts on `t3/api-config-contract`.

Decision numbers were reserved to avoid clashes: D-037 for WS-1, D-038 for WS-2 and D-039 upward for WS-3. WS-5 (UI kit) and WS-7 (guardrails) remain queued.

On 2026-12-27, WS-1 was merged into local `stage` at `slides@7cf23bb`: 35 files, +1443/−317. Its last fixes were reviewed by the orchestrator, not by a fourth reviewer. They deleted `tests/fakes/abort-timeouts.ts` in favour of `vi.spyOn(AbortSignal, "timeout")`, unmounted the exported `workspaceRoot` after each test (shuffle seeds 1, 7 and 42 pass, and fail without the fix), and killed mutants M11–M13. On `slides@a6f0117` the full check passed 1067/1067, and after `pnpm build:local` the full e2e list passed 38/38.

On 2026-12-27, the first ticket 13 review rejected it. The lock wait loop at `packages/db/lib/migrate.ts:152-162` sleeps on the wall clock, and no routine test exercises it, so mutants that ignore `timeoutMs` or `retryMs` survive. The review also found that `@acme/db` already imported `@acme/config` on `stage`, which contradicts this page's 2026-12-26 claim that no server package does. ADR 0011 names only `@acme/http`, `@acme/storage` and `@acme/auth`. The exception is to be recorded in ADR 0011. Box 1 waits for isolated Neon.

On 2026-12-27, the first WS-2 review rejected it for three reasons. The literal-copy guard missed attributes, string literals inside expressions, MDX exports and quoted frontmatter keys (10 injected literals passed). The main site ships `lang="en" dir="ltr"` regardless of config. `faviconUrl` accepts extensions that Starlight refuses at build time. The work deferred from WS-2 goes into ticket 21. WS-3 (`t3/api-config-contract`, `slides@2021052`, 391 lines) finished, and its review started.

On 2026-12-27, the second ticket 13 review, on `slides@0982280`, rejected it again for three smaller reasons. First, the fake clock starts at 0, so a deadline that ignores the start time survives the lock test (mutant R3). Second, ADR 0011 names only the settings module as the `@acme/db` exception, but four other `@acme/db` modules import `@acme/config` too. Third, `packages/config/lib/limits.ts` conflicts with WS-1's two new `workspaceAccess` keys. The review confirmed that the `limitsFor`/`limitKeysFor` refactor gives identical results for all 9 consumers, and that 8 of 9 lock-loop mutants are killed. A fixes subagent started on the same branch.

On 2026-12-27, WS-2 was merged into local `stage` at `slides@69117a7`: 35 files, +890/−80. The orchestrator reviewed the last fix (`slides@c914454`), which names the Starlight root locale by `Intl.Locale(locale).baseName` while `lang` keeps the full tag. On `slides@de7dd96` the full check passed 1120/1120 tests, ast-grep 9/9, typecheck, lint, quality, knip and dup, and after `pnpm build:local` the e2e list passed 38/38. Ticket 21 (runtime site copy, `needs-triage`) arrived with the merge. The theme-select labels still come from Starlight.

On 2026-12-27, WS-3's fixes (`slides@9f18cf7`) were accepted without another review. `start()` now hands its `resources` straight to `createApiFromEnv`, which is no longer exported. A thrown settings write is attempted exactly once, and the bounded-contention test asserts the `CONTENDED_COPY` log. All 14 listed mutants are killed. The branch is 511 of 400 lines against `stage` and will be split at its commit boundaries on promotion. Ticket 13's fixes (`slides@6114e68`) were also accepted: the fake clock starts at 10_000, so mutant R3 now fails 4 tests, and a default-clock test kills R6. The Postgres 18 rerun is still owed, because the Docker engine was not running.

On 2026-12-27, WS-3 was merged into local `stage` at `slides@497d0eb`: 16 files, +398/−113. On `slides@9f18cf7` the full check passed 1077/1077 tests, ast-grep 9/9, typecheck, lint, quality, knip and dup, and after `pnpm build:local` the e2e list passed 38/38. The one conflict was in `decisions.md`, where D-038 and D-039 had both been appended. Both were kept, in order. WS-2 and WS-3 were each checked against `slides@91db1c3` but not together, so the combined tree gets a full check once ticket 13 has merged.

On 2026-12-27, ticket 13 was merged into local `stage` at `slides@215b55f`: 36 files, +1503/−179. On `slides@6114e68` the full check passed 1086/1086 tests, typecheck, lint, quality, knip and dup, and after `pnpm build:local` the e2e list passed 38/38. Box 1 waits for Neon, and the Postgres 18 rerun is still owed. The combined `stage` (`slides@215b55f`, holding WS-1 to WS-4 and ticket 13) then passed lint, quality, ast-grep 9/9, typecheck, knip, dup, the build and 38/38 e2e. Vitest passed 1148 of 1149: `tooling/ci/git-fixture.test.ts` timed out at 5 s while two subagents were running. Run alone it passed three times in about 0.9 s, so it gets the same 30 s file-level timeout as `pr-checks-cli.test.ts`. WS-5 (`t3/ui-kit-config-contract`, `slides@1fb75ba`, 1147 lines) went to review, and WS-7 started on `t3/config-guardrails`.

On 2026-12-27, the WS-5 review rejected `slides@1fb75ba` for two reasons. Three English strings still bypass the provider: the slider thumb names (`packages/ui/lib/choices.tsx:76-77`), the one-time-code digit names (`input-otp.tsx:10`) and the sidebar's `"Sidebar"` default (`sidebar.tsx:177`). The branch also conflicts with `stage` in `decisions.md`. The review confirmed that calendar days are formatted correctly in Los Angeles and Tokyo, that the shuffled seeds pass, that importing `@acme/config` into `@acme/ui` is allowed (ADR 0011 restricts only server packages) and that no snapshots changed. It killed 5 of 6 mutants, and the sixth (`dayNamer` without `timeZone: "UTC"`) survives on hosts east of UTC. On a temporary merge of `slides@1fb75ba` with `stage`, the typecheck, knip, dup, the build and 54/54 e2e passed, including `tests/e2e/ui.e2e.ts`. Format, lint, quality and Vitest were skipped by a scripting error, so they run on the fixed branch.

On 2026-12-27, WS-5 was merged into local `stage` at `slides@4b0055d`: 81 files, +1169/−254. The review fixes (`slides@3c71998`) label the slider thumbs, one-time-code digits and mobile sidebar from the provider, write page counts in the locale's digits and pin a west-of-UTC host for the calendar names. The orchestrator reviewed them and accepted them without another review. On `slides@3c71998` the full check passed 1180/1180 tests, ast-grep 9/9, typecheck, lint, quality, knip and dup, and after `pnpm build:local` the UI, smoke and web e2e passed 43/43.

On 2026-12-27, the WS-7 review rejected `slides@996dfe8` for three reasons. `literal-ui-copy` missed strings rendered as JSX children and false-positived on ternary conditions. The warning-severity `brand-literal-deploy-name` broke "no new warnings". `hard-coded-locale` missed an `undefined` locale. Its full check had passed on `slides@996dfe8`: 1176/1176 tests, ast-grep 23/23, the scan, typecheck, lint, quality, knip, dup, the build and 13/13 site e2e. The fixes (`slides@a56f956`) were accepted on their targeted checks, with 0 scan warnings and mutant M3 killed. The last step adds `packages/ui` to the rule scopes on top of WS-5.

On 2026-12-27, WS-7 was merged into local `stage` at `slides@02c071b`: 36 files, +1199/−101. Its last step (`slides@c32a79c`) adds `packages/ui/lib` to `literal-ui-copy` and `hard-coded-locale`. The only hit was the `chart.tsx` stylesheet, now excluded by a narrow `<style>`-element rule. An injected literal and a default locale in `calendar.tsx` both failed the scan. With WS-0 to WS-7 merged, `stage` at `slides@02c071b` passed the full check:
- format, lint, deps:check and quality
- 1207/1207 tests
- ast-grep 22/22 and a clean scan
- typecheck on all six projects
- knip and dup
- `pnpm build:local`
- 54/54 e2e: smoke, workspace-settings, authorship-theme, playwright setup and config, ui, apps/web and apps/site

Local `stage` is 362 files and +16456/−1422 ahead of `origin/stage`, and nothing has been pushed.

On 2026-12-27, the retro found three repeated frictions. Two subagents (WS-3, WS-5) lost uncommitted edits by reverting mutants with `git checkout`. Commit messages failed commitlint's 100-character line limit. Git Bash drops `TZ`, so one time-zone run silently used the host zone. Future briefs ask subagents to commit before mutating and to revert by copying the file back, and state the line limit. Running the orchestrator's full check while a branch's review is still running saved one cycle on WS-5 and WS-7.

On 2026-12-27, local `stage` was pushed to `origin/stage` (`455a05d..19aff02`) after the pre-push full check passed. Ticket 13's Postgres 18 evidence then passed 9/9 on `slides@19aff02`, against the disposable `postgres:18` container, using the elapsed-time lock wait. The scheduled nightly had failed on `origin/stage` at `slides@455a05d` on 2026-12-26 and 2026-12-27, before this push. Lighthouse could not launch Chrome, the Linux screenshot baselines of `tests/e2e/ui.e2e.ts` are missing and await review, and the keyboard-navigation and theme-property checks failed. A manual nightly run started on `slides@19aff02` (run 52108533559).

On 2026-12-27, a correction: this page's earlier claim that `tooling/policy/complexity.ts` exits 0 when it reports violations is wrong. On `t3/tooling-policy-fixes` (`slides@57c6b45`), a violation was injected for each of the six limits:
- function complexity
- cognitive complexity
- function length
- file length
- nesting depth
- parameter count

The injections went into `tooling/policy`, `apps/web/src`, `apps/api`, `apps/site` (frontmatter and `<script>`), `config` and `tests`. Every one exited 1, whether run directly, through `pnpm quality:complexity` or through `pnpm quality`. The file is unchanged. On the same branch, ticket 23 replaced the eight `-tsx.yml` twin rules and their jscpd markers with one Tsx rule each. `sgconfig.yml` now gives every script file the Tsx grammar through `languageGlobs`. `utilDirs` was tried and does not work, because a util matches only rules of its own language. `config/ast-grep/rule-language.test.ts` fails if a rule declares another grammar. Five rules that had no twin now also read `.tsx` files, and the real tree stays clean under them.

On 2026-12-27, the following landed on local `stage`:
- The nightly browser fixes, at `slides@0ff88c0`: Lighthouse launches Chromium with `--no-sandbox`, the `lang` assertion reads the configured locale, and the help headings get Starlight anchors again.
- A `nightly.yml` step that uploads screenshot candidates and Lighthouse reports on failure, at `slides@0ed4101`. actionlint 1.7.12 and zizmor 1.33.1 are now installed in `~/.local/bin`, with checksums verified.
- The 11 Linux screenshot baselines from nightly run 52112918059, at `slides@8493c9e`, and the 4 refreshed Windows help baselines, at `slides@66f277b`. The owner approved both.
- WS-6, at `slides@b74d736`: 43 files, +1245/−299. Its review found that a malformed `Host` header skipped the access check in the Vite adapter, and that the dev database passwords reached the hosted bundles. Both were fixed with tests.

The same nightly run still fails its Lighthouse budgets. `/app` has a median total blocking time of 331 ms against a 200 ms budget, `/app` scores 0.93 on performance and `/help` 0.92, both against 0.95. A fix is in progress on `t3/lighthouse-budgets`. Ticket 21 (`t3/site-runtime-copy`, `slides@6a21e01`, 587 lines) is in review. On the owner's request, `AGENTS.md` now asks agents to verify once at the end of a branch (`slides@08bbbfd`).

Later on 2026-12-27, ticket 21 landed on local `stage` in two slices, the guest Worker at `slides@5ab2653` and public site copy at `slides@8f2cb75`. Both passed their full checks. The guest slice passed 38 built-stack tests. The public site slice passed 13 targeted smoke and settings tests, including publishing and rolling back copy through the real API. [Ticket 21](../../../../.scratch/phase-5-environments-ci-and-staging/issues/21-site-runtime-copy.md)

On 2026-12-27, the Lighthouse fix at `slides@d561960` reduced the workspace screen chunk to 226 kB and added a metric-matched font fallback. All 34 local Windows UI and Lighthouse tests passed. Median total blocking time was 187 ms on `/app`, and `/help` scored 0.99 for performance. The font regression test failed against the earlier CSS. This run used the existing budgets and approved screenshot baselines.

On 2026-12-27, the post-merge review of ticket 21 and the Lighthouse fix (`slides@fa56b86..76055fc`) found that the guest Worker and RuntimeHead fell back to the build's values without reporting it, against D-037. The fixes merged at `slides@1644cc9`. Each failed published read now goes through `reportError` via `apps/site/src/published-read.ts`, `API_ORIGIN` is required on the site Worker, and new tests cover `no-store` on guest fallbacks, the built `/help` and 404 markup, and the font swap route. Removing the reporting fails 7 of 10 read tests. The full check passed (Vitest 1262/1262) with 38 built-stack and 19 UI tests. The `satteri` prerender plugin stays, because its removal was only tested on Windows. [Ticket 21](../../../../.scratch/phase-5-environments-ci-and-staging/issues/21-site-runtime-copy.md)

On 2026-12-27, `origin/stage` reached `slides@ce8a8c6` after the pre-push full check passed (Vitest 1262/1262). Five Dependabot updates had been merged on GitHub in the meantime (Playwright 1.66.1, fast-check 5.0.1, syncpack 15.6.0 and `@lhci/cli` 0.18.0), and two follow-up fixes were needed.
- fast-check 5 has no default export, and `fc.assert` now always returns a Promise. An unawaited assertion lets a broken property pass as an unhandled rejection. Both property tests now await it, and each fails when its property is broken (`slides@e05faae`; the owner approved the change to the protected `tooling/security/push-policy.test.ts`).
- The lockfile still resolved `@axe-core/playwright`'s `playwright-core` peer to 1.66.0, so `tsc` saw two `Page` types. `pnpm dedupe --offline` dropped the stale copy (`slides@ce8a8c6`).

One attempt pushed from a linked worktree. Git exports an absolute `GIT_DIR` to hooks there, so 13 git-fixture tests ran against the real repository and set `core.bare = true`. The setting was restored and no ref changed. Pushes now run from the main checkout only, and the test helpers do not yet clear inherited `GIT_*` variables. Nightly run 52149224689 passed on `slides@ce8a8c6`: browser regression, Lighthouse and accessibility, Postgres 18 and the API contract.

On 2026-12-28, the test git isolation merged at `slides@74b0946`. Every test repository now comes from `initTestRepository` in `tooling/ci/test-repository.ts`. It clears the repository-selecting `GIT_*` variables that git exports to hooks, and the new ast-grep rule `test-repository` rejects a direct `git init` in test and e2e files. With `GIT_DIR` pointed at a victim repository, the six affected test files passed and left it byte-identical. The old code failed 22 tests and changed it. The full check passed with Vitest 1266/1266 and ast-grep 15/15.

On 2026-12-28, the Phase 5 ticket statuses were updated to match `slides@33efb95`.
- `done`: tickets 01, 03–08 and 20–23. Their code is merged on `stage` and verified.
- `ready-for-human`: tickets 02, 09–17 and 19. Their code or procedure is merged, but each still needs the owner. Tickets 09 and 19 need a real R2 check. Tickets 10 and 11 need a human review of their workflows. Tickets 12–17 need live staging accounts. Ticket 02 needs the recovery rehearsal the owner waived on 2026-12-26.
- `ready-for-agent`: ticket 18, the phase gate. It can run only after the live steps.

On 2026-12-28, at the owner's request, `AGENTS.md` added `done` to the triage labels, for a ticket merged into `stage` and verified. Phases 1–4 already used it. Until then, Phase 5 tickets kept their `Status:` line when done, because the table had no done state (see the 2026-12-25 entry for ticket 19).

On 2026-12-28, the owner confirmed decisions D-036 to D-041. They are now grade C and `accepted` in the Phase 5 decision log, and the [decision sources](../decision-sources.md) index lists all six:
- D-036: provider budgets
- D-037: browser `reportError` fallbacks
- D-038: site settings snapshot plus runtime refresh
- D-039: settings delivery retries
- D-040: UI kit labels
- D-041: generated `wrangler.jsonc`

On 2026-12-28, the Phase 5 gate fixes merged into `stage` at `slides@1b6765e`. Ticket 18's tooling and the remaining code gaps had landed earlier, at `slides@2a3c0e1`, from a Codex session. The fixes cover Codex's startup trim, three coverage branches and a template-literal fix. `pnpm test:coverage` now leaves out the four suites that run Astro builds in-process, because Astro's Vite runner made the V8 provider write negative branch counts.

Measured on an idle Windows machine:
- Changed-branch coverage against `origin/main`: 92.88% (1801/1939), with a schema-valid report.
- Lighthouse median total blocking time: `/app` 78 ms, home 76 ms and help 68 ms, against a 200 ms budget. The earlier 313 ms was measured while other tests loaded the machine.
- Tests: 33 UI tests and 38 built-stack e2e tests passed.

Stryker was skipped at the owner's request, because a full run was estimated at about 44 hours.

On 2026-12-28, nightly run 52267135615 passed on `slides@e9abcf0`, including Lighthouse on hosted runners. Its jobs were browser regression, Lighthouse and accessibility, Postgres 18 and the API contract.
