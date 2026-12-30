import { join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { allocateStackPorts, httpReady, removeStackWorkspace, stackWorkspace } from "./stack-fixtures.ts";
import { runLocalStack } from "./local-stack.ts";

test("only the local API receives the offline Dodo and Brevo connections", async () => {
  const names = ["DODO_API_KEY", "DODO_API_BASE_URL", "BREVO_API_KEY", "BREVO_API_BASE_URL"];
  const present = (rule: "some" | "every") =>
    `${JSON.stringify([...names, "BREVO_SENDER_NAME", "BREVO_SENDER_EMAIL"])}.${rule}((name) => process.env[name])`;
  const dir = stackWorkspace({
    site: httpReady("/", `if (${present("some")}) process.exit(1);`),
    web: httpReady("/sign-in", `if (${present("some")}) process.exit(1);`),
    api: httpReady("/healthz", `if (!${present("every")}) process.exit(1);`),
  });
  onTestFinished(() => removeStackWorkspace(dir));
  const controller = new AbortController();
  const options = { appsRoot: join(dir, "apps"), host: "127.0.0.1", ports: await allocateStackPorts() };
  await runLocalStack("start", () => controller.abort(), controller.signal, options);
  expect(controller.signal.aborted).toBe(true);
}, 30_000);
