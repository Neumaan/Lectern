# Phase 1 local verification

On 2026-12-17, the Windows run exposed a shutdown race when Playwright managed the stack as a shell command. Slides commit `a2701cd` moved Playwright startup and teardown into the stack supervisor and relocated the workspace browser assertions to the root browser suite. [Local startup and smoke test](../03-spec/phase-1-monorepo-and-quality-baseline.md#local-startup-and-smoke-test)

On 2026-12-17, the resumed run used Slides commit `3adb14d` as the local comparison base. Slides commit `d612c53` added executable checks for the 90% thresholds, a missing report, and a pure rename. [Evidence tests](../../tooling/local-evidence.test.ts)

[Phase 1 quality decisions](phase-1-quality.md)
