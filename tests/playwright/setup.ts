import { runStack } from "../../tooling/stack/stack.ts";

type StackStarter = (mode: "dev" | "start", ready: () => void, cancellation?: AbortSignal) => Promise<void>;

async function waitUntilStopped(stack: Promise<void>) {
  await stack;
  throw new Error("The Slides stack stopped before it was ready.");
}

async function settle(stack: Promise<void>) {
  try {
    await stack;
  } catch {
    return;
  }
}

export function createBrowserStack(start: StackStarter = runStack) {
  return async function startBrowserStack() {
    const cancellation = new AbortController();
    let resolveReady: () => void = () => undefined;
    const ready = new Promise<void>((resolve) => {
      resolveReady = resolve;
    });
    const stack = start("start", resolveReady, cancellation.signal);
    const settled = settle(stack);
    await Promise.race([ready, waitUntilStopped(stack)]);
    return async () => {
      cancellation.abort();
      await settled;
      await stack;
    };
  };
}

export default createBrowserStack();
