import { runStack } from "./tooling/stack.ts";

type StackStarter = (mode: "dev" | "start", ready: () => void, cancellation?: AbortSignal) => Promise<void>;

export function createBrowserStack(start: StackStarter = runStack) {
  return async function startBrowserStack() {
    const cancellation = new AbortController();
    const ready = Promise.withResolvers<void>();
    const stack = start("start", ready.resolve, cancellation.signal);
    const stopped = stack.then(() => {
      throw new Error("The Slides stack stopped before it was ready.");
    });
    await Promise.race([ready.promise, stopped]);
    return async () => {
      cancellation.abort();
      await stack;
    };
  };
}

export default createBrowserStack();
