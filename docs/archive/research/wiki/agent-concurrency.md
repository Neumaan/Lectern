# Agent concurrency on the owner's machine

On 2026-12-25, three implementer subagents ran at once on the owner's Windows machine, which has 8 GB of RAM. About 0.4 GB was left free. `pnpm knip` crashed with `RangeError: Array buffer allocation failed`, and it crashed the same way on a clean `stage`. `pnpm check` had timeout failures in `apps/web/src/main.test.tsx` and `apps/api/src/probes.test.ts`. Both tests passed when run alone. [Phase 5 progress](phase-5-progress.md)

On 2026-12-25, the owner decided that implementer subagents run one at a time.
