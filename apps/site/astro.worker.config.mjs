import cloudflare from "@astrojs/cloudflare";
import { defineConfig } from "astro/config";
import { fileURLToPath } from "node:url";
import { workerRoot } from "./prepare-worker.mjs";
import { loadPublicSiteEnv } from "./src/env.ts";

const { content, localization, http } = loadPublicSiteEnv();

/** The guest page and Worker run on Workers, where the build's settings and budget reach them only as defines. */
const workerDefines = {
  __GUEST_UNAVAILABLE_PAGE__: JSON.stringify({
    lang: localization.locale,
    dir: localization.direction,
    heading: content.copy.guestUnavailableHeading,
  }),
  __SITE_NOT_FOUND_MESSAGE__: JSON.stringify(content.copy.notFoundSiteMessage),
  // The Worker reads the published copy within the deployment's HTTP budget and keeps these values on failure.
  __SITE_HTTP_BUDGET__: JSON.stringify(http),
};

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
  vite: { define: workerDefines, preview: { strictPort: true } },
});
