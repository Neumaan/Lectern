import { afterEach, beforeEach, vi } from "vitest";

/**
 * Clears the timers each test of the calling file leaves behind. Clerk's browser client keeps retrying its storage
 * lock after a test ends, and a retry that fires once the DOM is gone fails the whole run. Call it before the file
 * registers its own hooks, so it cleans up after them.
 */
export function clearLeftoverTimers() {
  let drop: () => void = () => undefined;
  beforeEach(() => {
    const started = vi.spyOn(globalThis, "setTimeout");
    drop = () => {
      for (const call of started.mock.results) if (call.type === "return") clearTimeout(call.value);
      started.mockRestore();
    };
  });
  afterEach(() => drop());
}
