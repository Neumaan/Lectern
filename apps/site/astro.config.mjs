import starlight from "@astrojs/starlight";
import { defineConfig, envField } from "astro/config";
import { parseSiteEnv } from "@acme/config";
import { localStack as local } from "@acme/local-stack";

const settings = parseSiteEnv(process.env);
const workspaceDefault = `http://${local.host}:${local.ports.web}/app`;

export const starlightOptions = {
  title: settings.productSettings.appName,
  customCss: ["@acme/ui/tokens.css"],
  expressiveCode: false,
  favicon: "/favicon.png",
  pagefind: false,
};

export default defineConfig({
  site: settings.siteOrigin,
  prefetch: false,
  env: {
    schema: {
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
