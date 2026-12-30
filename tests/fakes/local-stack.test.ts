import { join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { allocateStackPorts, httpReady, removeStackWorkspace, stackWorkspace } from "./stack-fixtures.ts";
import { runLocalStack } from "./local-stack.ts";

test("only the local API receives the offline Dodo connection", async () => {
  const dir = stackWorkspace({
    site: httpReady("/", "if (process.env.DODO_API_KEY) process.exit(1);"),
    web: httpReady("/sign-in", "if (process.env.DODO_API_KEY) process.exit(1);"),
    api: httpReady(
      "/healthz",
      "if (!process.env.DODO_API_KEY || !process.env.DODO_API_BASE_URL) process.exit(1);",
    ),
  });
  onTestFinished(() => removeStackWorkspace(dir));
  const controller = new AbortController();
  const options = { appsRoot: join(dir, "apps"), host: "127.0.0.1", ports: await allocateStackPorts() };
  await runLocalStack("start", () => controller.abort(), controller.signal, options);
  expect(controller.signal.aborted).toBe(true);
}, 30_000);
