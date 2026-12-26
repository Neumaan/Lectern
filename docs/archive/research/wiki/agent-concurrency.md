# Agent concurrency on the owner's machine

On 2026-12-25, three implementer subagents ran at once on the owner's Windows machine, which has 8 GB of RAM. About 0.4 GB was left free. `pnpm knip` crashed with `RangeError: Array buffer allocation failed`, and it crashed the same way on a clean `stage`. `pnpm check` had timeout failures in `apps/web/src/main.test.tsx` and `apps/api/src/probes.test.ts`. Both tests passed when run alone. [Phase 5 progress](phase-5-progress.md)

On 2026-12-25, the owner decided that implementer subagents run one at a time.

On 2026-12-25, `pnpm knip` crashed on every run unless `KNIP_DISABLE_RAW_TRANSFER=1` was set, because the parser tries to reserve 6 GiB. Commit `slides@b9504fb` had already set the same variable for the knip test fixture. The owner chose to have the variable added to the `pnpm knip` script and declined a setup script for actionlint and zizmor.

On 2026-12-26, the owner reversed the one-at-a-time rule. The owner asked for many subagents to run in parallel, each on its own branch, with each one's work reviewed against its brief and accepted only if it is correct. Superseded: the 2026-12-25 one-at-a-time decision above.
