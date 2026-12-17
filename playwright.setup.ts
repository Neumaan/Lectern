import { runStack } from "./tooling/stack.ts";

export default async function startBrowserStack() {
  const cancellation = new AbortController();
  const ready = Promise.withResolvers<void>();
  const stack = runStack("start", ready.resolve, cancellation.signal);
  const stopped = stack.then(() => {
    throw new Error("The Slides stack stopped before it was ready.");
  });
  await Promise.race([ready.promise, stopped]);
  return async () => {
    cancellation.abort();
    await stack;
  };
}
