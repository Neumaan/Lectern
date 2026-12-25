# Agent tooling retro

On 2026-12-25, a retro of the ticket 09 implementer session found six candidates. [Retro thread](t3-thread://v2/dd28be22-3cf9-462b-9626-399520ebcfde/thread:delegated-task:command%3Amcp%3Aedecbed0-0264-497a-bdc7-67ce3c88a39f%3Adelegate-task%3A990705fe-5f3b-4048-9b16-b06e4303f18e) · [Ticket 09](../../../../.scratch/phase-5-environments-ci-and-staging/issues/09-private-objects.md)

On 2026-12-25, the project owner accepted four of them, to be built after ticket 11:

- `pnpm pr:size`: a size check in `tooling/ci` that counts changed lines that aren't generated, measured from the merge-base, and fails above 400. Ticket 09 only measured its roughly 1,030 lines after the code was written.
- `pnpm check:changed`: a faster check that runs only the changed files' tests and lint, listed in `AGENTS.md`. The full `pnpm check` took about 16 minutes in that session and ran past the 600-second foreground limit.
- `AGENTS.md` permits `pnpm install --lockfile-only --offline` for adding a `workspace:*` link to an existing repo package. This narrows the "no `pnpm install` without asking" rule. Ticket 09 had edited `pnpm-lock.yaml` by hand.
- The commit hook's type-aware lint should agree with `pnpm lint` for `tests/fakes`, and an ast-grep rule should ban `/// <reference>` workarounds. That needs a protected `tsconfig` change for the owner to review. As of `slides@798edd7`, `tests/fakes/r2-bucket-server.ts:1` carries that workaround.

On 2026-12-25, two candidates were not taken up. One was a `CODEOWNERS` entry for `tests/fakes/**`, which was not offered because the project has one owner. The other was CRLF line endings, which `.gitattributes` already normalizes when files are committed.

Related: [Agent concurrency](agent-concurrency.md).

On 2026-12-25, the commit hook for workflow files needed actionlint 1.7.12 and zizmor 1.33.1, which were not installed. The hook also uses gitleaks 8.30.1 and osv-scanner 2.7.0, which were already installed through winget. With the owner's approval, a subagent downloaded the two missing tools from their GitHub releases and checked them against release checksums, GitHub asset digests and a zizmor attestation. It kept them in its scratchpad only.

On 2026-12-25, the Schemathesis merge found a second gap in the commit hook. Lint-staged runs oxfmt only on `apps`, `packages`, `tooling`, `tests` and `config`, while `pnpm check` also formats `.github`. A quoting difference in a workflow file got past the hook and failed `pnpm check`. This joined the accepted fix to make the commit hook agree with `pnpm check`.
