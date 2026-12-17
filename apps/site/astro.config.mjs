import starlight from "@astrojs/starlight";
import { defineConfig, envField } from "astro/config";
import { z } from "zod";
import local from "../../config/local-stack.json" with { type: "json" };

const site = z
  .url({ protocol: /^https?$/u })
  .parse(process.env["PUBLIC_SITE_ORIGIN"] ?? `http://${local.host}:${local.ports.site}`);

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
  integrations: [
    starlight({
      title: "Slides",
      expressiveCode: false,
      favicon: "/favicon.png",
      pagefind: false,
    }),
  ],
  vite: {
    server: { strictPort: true },
    preview: { strictPort: true },
  },
});
