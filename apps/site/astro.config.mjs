import starlight from "@astrojs/starlight";
import { defineConfig, envField } from "astro/config";
import { APP_ROUTES, parseSiteEnv } from "@acme/config";
import { localStack as local } from "@acme/local-stack";
import { fileURLToPath } from "node:url";

const settings = parseSiteEnv(process.env);
const workspaceDefault = `http://${local.host}:${local.ports.web}${APP_ROUTES.workspace}`;

export const starlightOptions = {
  title: settings.productSettings.appName,
  customCss: ["@acme/ui/tokens.css"],
  expressiveCode: false,
  favicon: "/favicon.png",
  pagefind: false,
  components: { Head: fileURLToPath(new URL("./src/components/RuntimeHead.astro", import.meta.url)) },
};

export default defineConfig({
  ...(process.env["APP_ENVIRONMENT"] === "staging" ? {} : { site: settings.siteOrigin }),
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
    server: { strictPort: true },
    preview: { strictPort: true },
  },
});
