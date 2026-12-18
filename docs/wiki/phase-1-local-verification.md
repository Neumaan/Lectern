# Phase 1 local verification

On 2026-12-17, the Windows run exposed a shutdown race when Playwright managed the stack as a shell command. Slides commit `a2701cd` moved Playwright startup and teardown into the stack supervisor and relocated the workspace browser assertions to the root browser suite. [Local startup and smoke test](../03-spec/phase-1-monorepo-and-quality-baseline.md#local-startup-and-smoke-test)

On 2026-12-17, the resumed run used Slides commit `3adb14d` as the local comparison base. Slides commit `d612c53` added executable checks for the 90% thresholds, a missing report, and a pure rename. [Evidence tests](../../tooling/local-evidence.test.ts)

On 2026-12-18, as of `slides@f4ee549`, full local scoring against `3adb14d` passed **F4 changed-file mutation coverage (`91.09%`, `1155/1268`)** and **F5 changed-branch coverage (`92.86%`, `234/252`)** across `167` Vitest tests (`33` files), plus passing `format:check`, `lint`, `deps:check`, `quality`, `dup`, `knip`, and `test:quality`. On `slides@a41437a`, `build`, `test:e2e` (`11/11`), `security:check`, `workflows:check`, `test:security` (`2/2`), and `20/31` UI/axe/Lighthouse checks passed (`11` screenshot tests remain unapproved pending owner baseline review). `apps/site` `tsc` (`skipLibCheck: false`) still reports `76` upstream declaration errors in `node_modules`, and hosted `main` branch protection awaits a GitHub remote. [Closing ticket](../../.scratch/phase-1-monorepo-and-quality-baseline/issues/09-closing-evidence.md)

[Phase 1 quality decisions](phase-1-quality.md)
