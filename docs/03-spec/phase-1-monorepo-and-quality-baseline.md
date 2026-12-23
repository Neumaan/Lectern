# Phase 1. Monorepo and quality baseline

This specification covers the first runnable local workspace and its quality gates. It records the Phase 1 slice of the [build plan](spec-plan.md#phase-1-monorepo-and-quality-baseline).

The [detailed Phase 1 tracker specification](../../.scratch/phase-1-monorepo-and-quality-baseline/spec.md) expands this approved record with requirement IDs, strict configuration targets, command contracts, UI gates, acceptance cases and a complete stack disposition. It is specification only and does not change the implementation status below.

## Implementation status

`stage` contains the pnpm workspace, the build graph, the three applications and the root development and production launchers. Implementation and local verification are complete: the built-stack smoke, shared UI tests, quality checks, coverage and mutation evidence, and UI, axe and Lighthouse audits passed. Hosted GitHub promotion checks await a configured remote. [Local verification evidence](testing.md#phase-1-tooling)

From the repository root, use Node.js 26.15.1 and pnpm 12.29.0 to run the available checks. The [root toolchain record](phase-1-toolchain.md) lists the workspace pins and package review.

```powershell
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm build:local
pnpm test:e2e
```

Use `pnpm check`, `pnpm knip` and `pnpm dup` to check source. Use `pnpm test:coverage` and `pnpm test:mutation` for separate local reports. `pnpm verify:local <base>` validates the clean commit and Git base before collecting reports, then scores changed-file mutation coverage and changed branch coverage against that base.

## Approved baseline

- Use one pnpm workspace, one lockfile, and a Turborepo task graph. The entry points are `apps/site` (Astro and Starlight), `apps/web` (Vite and React), and `apps/api` (Fastify). Shared packages expose their TypeScript source through public root exports. [Workspace decision](../01-decisions/D-019-monorepo-and-package-manager.md)
- Use exact pins of Node.js 26.15.1 LTS, pnpm 12.29.0, and TypeScript 7.1.2 for development and CI. Verify the combination with a clean build and frozen install. [Node.js release](https://nodejs.org/en/blog/release/v26.15.1) · [pnpm release](https://registry.npmjs.org/pnpm/12.29.0) · [TypeScript release](https://registry.npmjs.org/typescript/7.1.2)
- Verify clean setup in native Windows PowerShell and on Linux. Use Linux for GitHub Actions. Verify local Windows setup and hooks before marking Phase 1 complete.
- Use TypeScript 7 as the sole typechecker. Keep Astro templates thin and put logic in `.ts` or `.tsx` files checked by TypeScript. Verify the templates through the build and real-browser smoke test. Revisit template typechecking when stable Astro support for TypeScript 7 is available. [Astro compatibility tracking](https://github.com/withastro/roadmap/discussions/1321)
- Run Vitest, Playwright smoke, full repo-wide Stryker, and diff coverage on the developer's machine. GitHub Actions verifies the promotion branch and runs fast source checks on pull requests. [Quality decision](../01-decisions/D-032-quality-gates.md)
- The project owner reviews the initial protected TypeScript, testing, CI, and other quality configuration files. [Repository rules](../../AGENTS.md#files-you-must-not-edit-without-a-human-reviewer)
- Keep each pull request under 400 changed lines of non-generated code. Prove the full Phase 1 gate on the pull request that completes the baseline.
- Astro owns guest routing. The Phase 1 smoke test exercises the site, workspace, and API without a share link.

## Local startup and smoke test

Run `pnpm dev` from the repository root to start all three apps on the fixed localhost ports below. If a port is busy, report which port is in use and fail startup.

| App | Local port | Phase 1 entry points |
|---|---:|---|
| `apps/site` | 4321 | `/` and `/help` |
| `apps/web` | 5173 | `/app` |
| `apps/api` | 3000 | `GET /healthz` returns HTTP 200 with `{"status":"ok"}` |

Run `pnpm build:local` then `pnpm start` to preview the built stack. The root launcher prefixes each child process's logs with the application name. Use Ctrl+C to stop the stack. If startup reports a busy port, stop its owning process or close the other stack session before retrying.

Open [the public site](http://127.0.0.1:4321/), [help](http://127.0.0.1:4321/help) or [the workspace](http://127.0.0.1:5173/app). To explore the shared Authorship UI catalog, run `pnpm --filter @acme/ui storybook` and open [Storybook](http://127.0.0.1:6006/). The workspace uses the shared theme and shows the configured product name and artifact types. Phase 6 adds customer sign-in, sessions and recovery. Phase 8 adds the product website and onboarding, and Phase 12 adds the full editor. [Build plan](spec-plan.md)

Run `pnpm test:e2e` to build and start all three apps without credentials or a database. Chromium opens and reloads `/`, `/help`, and `/app`. The suite checks the API's exact status response, workspace navigation and error recovery, and missing assets. Playwright stops the stack when the suite ends.

## Branch and merge policy

Initialize `main` once on GitHub. Base `stage` and the work branches on that initial commit.

Promote work through `stage` and open a pull request from the repository's `stage` to `main`. The local pre-push hook rejects every ref update targeting `main`. The GitHub pull request workflow rejects promotion from any other branch or repository.

Once GitHub has the initial `main` branch, enforce pull requests through a ruleset targeting `main`. Leave the bypass list empty and require the **Promotion branch** and **Source quality** checks. Block force pushes and deletion on `main`. The local hook supplies early feedback, and the ruleset enforces the policy for all clients.

Install gitleaks 8.30.1, OSV-Scanner 2.7.0, actionlint 1.7.12 and zizmor 1.33.1 on your PATH. The pre-commit hook runs read-only checks on staged source and workflow files, redacts findings from the staged secret scan, and queries current OSV advisories for the staged lockfile. Commitlint enforces Conventional Commits. Run `pnpm security:check` to scan the working tree and its lockfile, `pnpm workflows:check` to validate Actions and Dependabot definitions, and `pnpm test:security` to exercise the secret and workflow rejection fixtures. Dependabot targets `stage` for npm and Actions version updates, which follow the usual pull request review.

Source CI scans the pull request commit range for secrets and runs the declared static gates, including `pnpm typecheck` and `pnpm deps:check`. Pre-push runs `pnpm check`, Knip, duplication and dependency checks locally. Type-aware lint runs against full projects during pre-push and source CI. Run `pnpm verify:local origin/stage` before opening a PR into `stage`, or `pnpm verify:local origin/main` when promoting `stage` to `main`. The command generates coverage and mutation reports and scores the diff. A Git base and a tested commit are required to score a PR.

Attach the tested commit, red and green test results, diff branch coverage, and changed-file mutation results to the pull request. The project owner verifies this evidence before promotion. Document any surviving mutants. Record a warning if test-first chronology cannot be established. Show that a test move or a stronger replacement preserves its assertions.

## Complexity and size

Run `pnpm quality` from the repo root. The pre-push hook and the GitHub Actions check use the same command and limits. Diagnostics report the rule and source location. Make the Actions check required when the GitHub repository is available.

| ID | Rule | Maximum | Severity |
|---|---|---:|---|
| A1 | Cyclomatic complexity per function | 10 | Error |
| A2 | Cognitive complexity per function | 15 | Error |
| A3 | Function length in lines | 40 | Error |
| A4 | File length in lines | 300 | Error |
| A5 | Nesting depth | 3 | Error |
| A6 | Parameters per function | 4 | Warning |

Check first-party app code, shared packages, tests, and tooling. Count physical lines, including blanks and comments, and measure complete Astro files for A4. A5 measures code block nesting. Exclude dependency and generated output directories, lockfiles, and prose docs.

Use Oxlint for A1, A3, A5, and A6, Biome's cognitive-complexity rule for A2, and a physical line count for A4. A1–A5 report errors. A6 reports a warning and fails the command, so a function with five or more parameters must be fixed before push and PR approval. Verify each threshold with an at-limit and an over-limit case.

## Duplication

Run `pnpm dup` with jscpd's default block size. Scan first-party source and exclude generated output. Fail on any detected duplicate block.

## Dead code and leftovers

| ID | Requirement | Severity |
|---|---|---|
| C1 | Reject unused exports, files, functions, parameters, and dependencies through Knip and TypeScript's `noUnusedLocals` and `noUnusedParameters`. | Error |
| C2 | Parse comments to detect disabled code. | Error |
| C3 | When a change adds a replacement function and leaves the old function with zero references, delete the old function. | Error |
| C4 | Reject unreachable branches and code after `return` or `throw`. | Error |
| C5 | Reject leftover debug output, including `console.log`, `print`, and `debugger`. | Error |
| C6 | Remove code that serves no current purpose, including disabled code left in a comment. | Error |

Oxlint enforces C4 and C5 in `pnpm quality`. C5 allows explicit `window.print()` for user-facing print actions.

## Tests

| ID | Requirement | Severity |
|---|---|---|
| F1 | Give every first-party executable source file a matching test file. A `foo.ts` source file has a `foo.test.ts` test file. Generated files and type-only declarations are excluded. | Error |
| F2 | Require assertions about actual behavior. Reject tests with zero assertions and tautologies such as `expect(true)`. | Error |
| F3 | Reject tests that only verify snapshots or that mock the behavior under test. | Error |
| F4 | Use the full local Stryker report to require at least 90% mutation coverage on changed source files. Review surviving mutants. | Error |
| F5 | Require at least 90% coverage of branches whose condition or body intersects changed lines. A diff without changed branches has no branch-coverage minimum. | Error |
| F6 | Show that a new behavior test fails on the old code and passes on the new code. | Error |
| F7 | Derive tests from the spec and write them before the implementation. | Warning |
| F8 | Reject focused or skipped tests, test or assertion deletions, and changes that weaken a test to hide a bug. | Error |

Biome detects focused and skipped tests in `pnpm quality`. The parser checks comments and test structure in JavaScript and TypeScript. It checks for matching test files for Astro sources as well. Knip checks unused files, exports and dependencies. The TypeScript unused-local and unused-parameter checks depend on the pending TypeScript configuration. Review red and green evidence and assertion preservation in the pull request.
