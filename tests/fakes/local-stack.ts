import { runStack, runStackCli } from "../../tooling/stack/stack.ts";

import { startBrevo } from "./brevo.ts";
import { startDodo } from "./dodo.ts";

export const runLocalStack: typeof runStack = async (mode, ready, signal, options) => {
  const [dodo, brevo] = await Promise.all([startDodo(), startBrevo()]);
  try {
    await runStack(mode, ready, signal, { ...options, dodo: dodo.options, brevo: brevo.options });
  } finally {
    await Promise.all([dodo.close(), brevo.close()]);
  }
};

if (import.meta.main) await runStackCli(process.argv.slice(2), runLocalStack);
