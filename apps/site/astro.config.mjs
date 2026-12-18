import starlight from "@astrojs/starlight";
import { defineConfig, envField } from "astro/config";
import { z } from "zod";
import { localStack as local } from "@acme/local-stack";

const site = z
  .url({ protocol: /^https?$/u })
  .parse(process.env["PUBLIC_SITE_ORIGIN"] ?? `http://${local.host}:${local.ports.site}`);

export const starlightOptions = {
  title: "Slides",
  expressiveCode: false,
  favicon: "/favicon.png",
  pagefind: false,
};

export default defineConfig({
  site,
  prefetch: false,
  env: {
    schema: {
      PUBLIC_WORKSPACE_URL: envField.string({
        context: "server",
        access: "public",
        optional: true,
        default: `http://${local.host}:${local.ports.web}/app`,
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
