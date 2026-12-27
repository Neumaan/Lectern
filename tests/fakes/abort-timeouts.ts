/**
 * Stands in for `AbortSignal.timeout`, which fake timers do not reach. Records the deadline each caller asks
 * for and hands back a signal that aborts only when the test calls `expire`.
 */
export function createAbortTimeoutRecorder() {
  const original = Object.getOwnPropertyDescriptor(AbortSignal, "timeout");
  const deadlines: number[] = [];
  const controller = new AbortController();
  const timeout = (ms: number) => {
    deadlines.push(ms);
    return controller.signal;
  };
  return {
    deadlines,
    install() {
      Object.defineProperty(AbortSignal, "timeout", { configurable: true, writable: true, value: timeout });
    },
    restore() {
      if (original) Object.defineProperty(AbortSignal, "timeout", original);
    },
    expire() {
      controller.abort(new DOMException("The deadline passed.", "TimeoutError"));
    },
  };
}
