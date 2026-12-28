import { fileURLToPath } from "node:url";
import { stagingDeclaration } from "@acme/config";
import { build } from "esbuild";
import { Miniflare } from "miniflare";
import { expect, onTestFinished, test } from "vitest";
import { createLocalHttpServerHarness } from "../../../../tests/fakes/local-http-server.ts";

async function bootKeepAwake(target: string) {
  const result = await build({
    entryPoints: [fileURLToPath(new URL("./worker.ts", import.meta.url))],
    bundle: true,
    write: false,
    platform: "browser",
    format: "esm",
  });
  const script = result.outputFiles[0];
  if (script === undefined) throw new Error("Keep-awake bundle is missing.");
  const runtime = new Miniflare({
    cf: false,
    enableDevRegistry: false,
    workers: [
      {
        config: {
          name: stagingDeclaration.workers.keepAwake.name,
          compatibilityDate: stagingDeclaration.workers.compatibilityDate,
          manifest: {
            mainModule: "worker.mjs",
            modules: { "worker.mjs": { type: "esm", contents: script.text } },
          },
          env: {
            APP_ENVIRONMENT: { type: "text", value: "local" },
            KEEP_AWAKE_TARGET_ORIGIN: { type: "text", value: target },
          },
        },
      },
    ],
  });
  onTestFinished(() => runtime.dispose());
  return runtime.getWorker();
}

test("dispatches the declared Cron through Workerd with its deployment bindings", async () => {
  const [cron] = stagingDeclaration.workers.keepAwake.crons;
  if (cron === undefined) throw new Error("Keep-awake Cron is missing from the staging declaration.");
  const origin = createLocalHttpServerHarness();
  onTestFinished(() => origin.close());
  const probes: Array<{ path: string | undefined; auth: string | undefined }> = [];
  const target = await origin.start((request, response) => {
    probes.push({ path: request.url, auth: request.headers.authorization });
    response.end('{"status":"ok"}');
  });
  const worker = await bootKeepAwake(target);
  await worker.scheduled({ cron, scheduledTime: new Date(0) });
  expect(probes).toEqual([{ path: stagingDeclaration.render.healthCheckPath, auth: undefined }]);
}, 30_000);
