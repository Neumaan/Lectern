import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { parseReleaseIdentity, parseWebEnv } from "@acme/config";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { visualizer } from "rollup-plugin-visualizer";
import { defineConfig, loadEnv } from "vite";
import type { Plugin } from "vite";
import { guardWorkspace } from "./workspace-access.ts";

export const visualizerOptions = {
  filename: "../../reports/bundle/workspace.html",
  gzipSize: true,
};

function workspaceAccessPlugin(apiOrigin: string, release: string | undefined): Plugin {
  return {
    name: "slides-workspace-access",
    configureServer(server) {
      server.middlewares.use(guardWorkspace(apiOrigin, true, release));
    },
    configurePreviewServer(server) {
      if (!existsSync(resolve(server.config.root, server.config.build.outDir, "index.html"))) {
        throw new Error("Workspace build is missing. Run the workspace build before starting it.");
      }
      server.middlewares.use(guardWorkspace(apiOrigin, false, release));
    },
  };
}
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ["VITE_", "APP_PROFILE", "APP_ENVIRONMENT", "RELEASE_IDENTITY"]);
  const webEnv = parseWebEnv(env);
  const release = parseReleaseIdentity(env);

  return {
    appType: "mpa",
    envPrefix: [],
    define: {
      __PUBLIC_SITE_ORIGIN__: JSON.stringify(webEnv.publicSiteOrigin),
      __API_ORIGIN__: JSON.stringify(webEnv.apiOrigin),
      __CLERK_PUBLISHABLE_KEY__: JSON.stringify(webEnv.clerkPublishableKey),
    },
    build: {
      rolldownOptions: {
        input: {
          workspace: resolve(import.meta.dirname, "index.html"),
          signIn: resolve(import.meta.dirname, "sign-in.html"),
        },
      },
    },
    plugins: [
      react({ compiler: true }),
      tailwindcss(),
      workspaceAccessPlugin(webEnv.apiOrigin, release),
      mode === "analyze" && visualizer(visualizerOptions),
    ],
  };
});
