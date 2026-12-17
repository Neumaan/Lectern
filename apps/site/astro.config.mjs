import starlight from "@astrojs/starlight";
import { defineConfig, envField } from "astro/config";

export default defineConfig({
  prefetch: false,
  env: {
    schema: {
      PUBLIC_WORKSPACE_URL: envField.string({
        context: "server",
        access: "public",
        optional: true,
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
