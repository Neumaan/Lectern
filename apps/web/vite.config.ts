import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { limitsFor, parseLimitsEnv, parseWebEnv, type ConsumerLimits } from "@acme/config";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { visualizer } from "rollup-plugin-visualizer";
import { defineConfig, loadEnv } from "vite";
import type { Plugin } from "vite";
import { guardWorkspace, shellDocuments } from "./workspace-access.ts";

export const visualizerOptions = {
  filename: "../../reports/bundle/workspace.html",
  gzipSize: true,
};

/** The workspace access deadlines are deployment settings, tuned through their env vars. */
const workspaceAccessEnv = [
  "SIGN_IN_SESSION_DEADLINE_MS",
  "SESSION_EXCHANGE_DEADLINE_MS",
  "SESSION_CHECK_DEADLINE_MS",
];

type WorkspaceAccess = { apiOrigin: string; limits: ConsumerLimits["workspaceAccess"] };

function workspaceAccessPlugin({ apiOrigin, limits }: WorkspaceAccess): Plugin {
  return {
    name: "slides-workspace-access",
    configureServer(server) {
      server.middlewares.use(
        guardWorkspace({ apiOrigin, development: true, limits, logger: server.config.logger }),
      );
    },
    configurePreviewServer(server) {
      if (!existsSync(resolve(server.config.root, server.config.build.outDir, shellDocuments.workspace))) {
        throw new Error("Workspace build is missing. Run the workspace build before starting it.");
      }
      server.middlewares.use(
        guardWorkspace({ apiOrigin, development: false, limits, logger: server.config.logger }),
      );
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ["VITE_", "APP_PROFILE", "APP_ENVIRONMENT", ...workspaceAccessEnv]);
  const webEnv = parseWebEnv(env);
  const limits = limitsFor("workspaceAccess", parseLimitsEnv(env));

  return {
    appType: "mpa",
    envPrefix: [],
    define: {
      __PUBLIC_SITE_ORIGIN__: JSON.stringify(webEnv.publicSiteOrigin),
      __API_ORIGIN__: JSON.stringify(webEnv.apiOrigin),
      __CLERK_PUBLISHABLE_KEY__: JSON.stringify(webEnv.clerkPublishableKey),
      __SIGN_IN_HANDOFF_DEADLINE_MS__: JSON.stringify(limits.handoffDeadlineMs),
    },
    build: {
      rolldownOptions: {
        input: {
          workspace: resolve(import.meta.dirname, shellDocuments.workspace),
          signIn: resolve(import.meta.dirname, shellDocuments.signIn),
        },
      },
    },
    plugins: [
      react({ compiler: true }),
      tailwindcss(),
      workspaceAccessPlugin({ apiOrigin: webEnv.apiOrigin, limits }),
      mode === "analyze" && visualizer(visualizerOptions),
    ],
  };
});
