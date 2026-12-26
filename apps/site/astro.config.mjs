import starlight from "@astrojs/starlight";
import { defineConfig, envField } from "astro/config";
import { APP_ROUTES } from "@acme/config";
import { localStack as local } from "@acme/local-stack";
import { fileURLToPath } from "node:url";
import { loadPublicSiteEnv } from "./src/env.ts";

const settings = loadPublicSiteEnv();
const workspaceDefault = `http://${local.workspaceHost}:${local.ports.web}${APP_ROUTES.workspace}`;

export const starlightOptions = {
  title: settings.productSettings.appName,
  customCss: ["@acme/ui/tokens.css"],
  expressiveCode: false,
  favicon: "/favicon.png",
  pagefind: false,
  components: { Head: fileURLToPath(new URL("./src/components/RuntimeHead.astro", import.meta.url)) },
};

export default defineConfig({
  ...(settings.staging ? {} : { site: settings.siteOrigin }),
  outDir: "./dist/public-site",
  prefetch: false,
  env: {
    schema: {
      PUBLIC_API_ORIGIN: envField.string({
        context: "client",
        access: "public",
        url: true,
        ...(settings.profile === "local" ? { default: `http://${local.host}:${local.ports.api}` } : {}),
      }),
      PUBLIC_WORKSPACE_URL: envField.string({
        context: "server",
        access: "public",
        optional: true,
        default: workspaceDefault,
        url: true,
        startsWith: "http",
      }),
    },
  },
  integrations: [starlight(starlightOptions)],
  vite: {
    define: { __RUNTIME_CONFIG_DEADLINE_MS__: JSON.stringify(settings.runtimeConfigDeadlineMs) },
    server: { strictPort: true },
    preview: { strictPort: true },
  },
});
