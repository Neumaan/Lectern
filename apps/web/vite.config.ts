import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { APP_ROUTES, parseWebEnv } from "@acme/config";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { visualizer } from "rollup-plugin-visualizer";
import { defineConfig, loadEnv } from "vite";
import type { Connect, Plugin } from "vite";

const workspacePrefix = `${APP_ROUTES.workspace}/`;

function isWorkspaceDocumentPath(path: string | undefined): boolean {
  if (path === undefined || !path.startsWith(workspacePrefix)) return false;
  return !/\.|%2e/i.test(path);
}

export const visualizerOptions = {
  filename: "../../reports/bundle/workspace.html",
  gzipSize: true,
};

function workspaceDocumentPath(requestUrl: string | undefined): string | undefined {
  if (requestUrl === undefined) return undefined;
  const parsed = URL.parse(requestUrl, "http://localhost");
  return parsed === null ? undefined : parsed.pathname;
}

const workspaceHistory: Connect.NextHandleFunction = (request, _response, next) => {
  const path = workspaceDocumentPath(request.url);
  const method = request.method;
  const acceptsHtml = request.headers.accept?.includes("text/html");

  if (
    (method === "GET" || method === "HEAD") &&
    (path === APP_ROUTES.workspace || (acceptsHtml && isWorkspaceDocumentPath(path)))
  ) {
    request.url = "/index.html";
  }
  next();
};

export const workspaceHistoryPlugin: Plugin = {
  name: "slides-workspace-history",
  configureServer(server) {
    server.middlewares.use(workspaceHistory);
  },
  configurePreviewServer(server) {
    if (!existsSync(resolve(server.config.root, server.config.build.outDir, "index.html"))) {
      throw new Error("Workspace build is missing. Run the workspace build before starting it.");
    }
    server.middlewares.use(workspaceHistory);
  },
};

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ["VITE_", "APP_PROFILE", "APP_ENVIRONMENT"]);
  const webEnv = parseWebEnv(env);

  return {
    appType: "mpa",
    envPrefix: [],
    define: {
      __PUBLIC_SITE_ORIGIN__: JSON.stringify(webEnv.publicSiteOrigin),
      __API_ORIGIN__: JSON.stringify(webEnv.apiOrigin),
    },
    plugins: [
      react({ compiler: true }),
      tailwindcss(),
      workspaceHistoryPlugin,
      mode === "analyze" && visualizer(visualizerOptions),
    ],
  };
});
