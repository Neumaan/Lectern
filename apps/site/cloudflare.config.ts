import { bindings, defineConfig } from "cf/config";
import { loadSiteWorkerEnv } from "./src/env.ts";
import * as entrypoint from "./src/worker.ts" with { type: "cf-worker" };

const settings = loadSiteWorkerEnv();

export default defineConfig({
  worker: {
    name: settings.worker.name,
    entrypoint: { default: entrypoint.default },
    compatibilityDate: settings.worker.compatibilityDate,
    assets: { runWorkerFirst: true, notFoundHandling: "404-page" },
    env: {
      PUBLIC_HOST: bindings.text(settings.publicHost),
      SHARE_HOST: bindings.text(settings.shareHost),
      STAGING: bindings.text(String(settings.staging)),
      RELEASE: bindings.text(settings.release ?? ""),
      API_ORIGIN: bindings.text(settings.apiOrigin),
    },
  },
});
