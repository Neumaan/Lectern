# Agent concurrency on the owner's machine

On 2026-12-25, three implementer subagents ran at once on the owner's Windows machine, which has 8 GB of RAM. About 0.4 GB was left free. `pnpm knip` crashed with `RangeError: Array buffer allocation failed`, and it crashed the same way on a clean `stage`. `pnpm check` had timeout failures in `apps/web/src/main.test.tsx` and `apps/api/src/probes.test.ts`. Both tests passed when run alone. [Phase 5 progress](phase-5-progress.md)

On 2026-12-25, the owner decided that implementer subagents run one at a time.

On 2026-12-25, `pnpm knip` crashed on every run unless `KNIP_DISABLE_RAW_TRANSFER=1` was set, because the parser tries to reserve 6 GiB. Commit `slides@b9504fb` had already set the same variable for the knip test fixture. The owner chose to have the variable added to the `pnpm knip` script and declined a setup script for actionlint and zizmor.

On 2026-12-26, the owner reversed the one-at-a-time rule. The owner asked for many subagents to run in parallel, each on its own branch, with each one's work reviewed against its brief and accepted only if it is correct. Superseded: the 2026-12-25 one-at-a-time decision above.

On 2026-12-26, with eight subagents running at once, the ticket 17 implementer failed with `SQLITE_IOERR` from the T3 server. The disk had 213 GB free, but bash on the host failed with `fork: Resource temporarily unavailable` (Win32 error 299). Memory was exhausted. The ticket 17 work survived uncommitted in its worktree (`t3/implement-rollback-safety`). It is restarted in the same worktree when another subagent finishes.

On 2026-12-26, the owner ruled that subagents run only targeted checks: the affected Vitest files, per-project typecheck, knip, dup and deps:check. The orchestrator runs the full `pnpm check` and e2e once per branch before merge, and hands failures to subagents. The four running subagents were told this mid-run. Superseded: the habit, following `AGENTS.md`'s "run `pnpm check` after every edit", of each subagent running the full suite two or three times per branch.
