/** Adds the deployment's provider deadline to a request, keeping any cancellation the caller already set. */
export function boundRequestBy(
  deadlineMs: number,
  timeout: (ms: number) => AbortSignal = (ms) => AbortSignal.timeout(ms),
): (request: RequestInit) => void {
  return (request) => {
    const deadline = timeout(deadlineMs);
    request.signal = request.signal ? AbortSignal.any([request.signal, deadline]) : deadline;
  };
}
