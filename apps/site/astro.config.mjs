import starlight from "@astrojs/starlight";
import { defineConfig, envField } from "astro/config";
import { z } from "zod";
import { localStack as local } from "@acme/local-stack";

const httpUrl = z.url({ protocol: /^https?$/u });

const site = httpUrl.parse(process.env["PUBLIC_SITE_ORIGIN"] ?? `http://${local.host}:${local.ports.site}`);
const workspaceDefault = `http://${local.host}:${local.ports.web}/app`;

z.object({ PUBLIC_WORKSPACE_URL: httpUrl }).parse({
  PUBLIC_WORKSPACE_URL: process.env["PUBLIC_WORKSPACE_URL"] ?? workspaceDefault,
});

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
