import cloudflare from "@astrojs/cloudflare";
import { defineConfig } from "astro/config";
import { fileURLToPath } from "node:url";
import { workerRoot } from "./prepare-worker.mjs";

export default defineConfig({
  adapter: cloudflare({ imageService: "passthrough" }),
  session: false,
  root: fileURLToPath(workerRoot),
  srcDir: fileURLToPath(new URL("./guest/", import.meta.url)),
  publicDir: fileURLToPath(new URL("./dist/public-site/", import.meta.url)),
  outDir: fileURLToPath(new URL("./dist/worker/", import.meta.url)),
  integrations: [
    {
      name: "lectern-guest-route",
      hooks: {
        "astro:config:setup": ({ injectRoute }) => {
          injectRoute({
            pattern: "/[artifactId]/[contentId]",
            entrypoint: fileURLToPath(new URL("./guest/GuestUnavailable.astro", import.meta.url)),
            prerender: false,
          });
        },
      },
    },
  ],
  vite: { preview: { strictPort: true } },
});
