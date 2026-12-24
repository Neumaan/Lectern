# Three-process lifecycle and browser acceptance

Status: done

Blocked by: 02, 03, 04.

Start and stop the real development and built processes through the root commands. Cover readiness, busy ports, startup failure, shutdown, direct browser navigation and exact health (T03–T10).

See the [Phase 1 spec](../spec.md#phase-1--monorepo-and-quality-baseline) for the implementation contracts and requirement-to-test matrix.

## Comments

- **2026-12-19:** Hardened `playwright.setup.ts` teardown by attaching a direct rejection observer (`const settled = stack.catch(() => undefined)`) and awaiting `settled` before `await stack` on teardown, with a regression test in `playwright.setup.test.ts` verifying no `unhandledRejection` fires on a mid-suite crash and that teardown rethrows the original error. Exported `RunningApp`, `stop`, `stopAll`, and `shouldPropagate` in `tooling/stack.ts` and added deterministic shutdown/error-aggregation/guard/default-writer/in-process-`EADDRINUSE` tests in `tooling/stack.test.ts` (placed there to keep `tooling/stack-lifecycle.test.ts` at 276/300 lines under `tooling/complexity.ts`).
- **Windows vs. Linux signal nuance:** On Windows, `child.kill("SIGTERM")` terminates the child directly via `TerminateProcess` rather than delivering a catchable POSIX signal, so a real child fixture cannot reliably exercise graceful-ignore -> `SIGKILL` -> hung-stdio cleanup (`stdout.destroy()`, `stderr.destroy()`, `unref()`) on Windows. Linux CI exercises POSIX signals, while the injected `StoppableChild` tests in `tooling/stack.test.ts` cover those shutdown paths deterministically on both Windows and Linux.
