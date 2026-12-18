import { existsSync } from "node:fs";
import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { visualizer } from "rollup-plugin-visualizer";
import { defineConfig, loadEnv } from "vite";
import type { Connect, Plugin } from "vite";
import { z } from "zod";
import { localStack as local } from "@acme/local-stack";

const publicSiteOrigin = z
  .url({ protocol: /^https?$/ })
  .transform((value) => new URL(value))
  .refine((url) => url.pathname === "/" && !url.username && !url.password && !url.search && !url.hash)
  .transform((url) => url.origin);

function isWorkspaceDocumentPath(path: string | undefined): boolean {
  if (path === undefined || !path.startsWith("/app/")) return false;
  return !/\.|%2e/i.test(path);
}

const siteOriginPrefix = "VITE_PUBLIC_SITE_ORIGIN";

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
    (path === "/app" || (acceptsHtml && isWorkspaceDocumentPath(path)))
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
  const env = loadEnv(mode, process.cwd(), siteOriginPrefix);
  const origin = publicSiteOrigin.safeParse(env[siteOriginPrefix] ?? `http://${local.host}:${local.ports.site}`);
  if (!origin.success) {
    throw new Error("VITE_PUBLIC_SITE_ORIGIN must be an HTTP or HTTPS origin.");
  }

  return {
    appType: "mpa",
    envPrefix: [],
    define: { __PUBLIC_SITE_ORIGIN__: JSON.stringify(origin.data) },
    plugins: [
      react({ compiler: true }),
      tailwindcss(),
      workspaceHistoryPlugin,
      mode === "analyze" && visualizer(visualizerOptions),
    ],
  };
});
