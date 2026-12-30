import { runStack, runStackCli } from "../../tooling/stack/stack.ts";

import { startDodo } from "./dodo.ts";

export const runLocalStack: typeof runStack = async (mode, ready, signal, options) => {
  const dodo = await startDodo();
  try {
    await runStack(mode, ready, signal, { ...options, dodo: dodo.options });
  } finally {
    await dodo.close();
  }
};

if (import.meta.main) await runStackCli(process.argv.slice(2), runLocalStack);
