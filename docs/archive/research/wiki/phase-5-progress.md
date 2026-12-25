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
