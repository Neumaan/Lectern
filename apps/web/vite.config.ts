import { existsSync } from "node:fs";
import { basename, resolve } from "node:path";
import {
  defaultAuthorshipTheme,
  defaultLocalization,
  defaultProductSettings,
  defaultPublicContent,
  formatCopy,
  limitEnvName,
  limitKeysFor,
  limitsFor,
  parseLimitsEnv,
  parseReleaseIdentity,
  parseWebEnv,
  parseWorkspaceProxySecretEnv,
  THEME_COOKIE_NAME,
  type ConsumerLimits,
  type WebEnv,
} from "@acme/config";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { visualizer } from "rollup-plugin-visualizer";
import { defineConfig, loadEnv } from "vite";
import type { Plugin } from "vite";
import { guardWorkspace } from "./workspace-access.ts";
import { escapeHtml, shellDocuments } from "./workspace-guard.ts";

export const visualizerOptions = {
  filename: "../../reports/bundle/workspace.html",
  gzipSize: true,
};

/** The workspace access limits are deployment settings, tuned through the env vars named after them. */
const deploymentEnv = limitKeysFor("workspaceAccess").map(limitEnvName);

type WorkspaceAccess = Pick<WebEnv, "apiOrigin" | "publicSiteOrigin"> & {
  limits: ConsumerLimits["workspaceAccess"];
  release: string | undefined;
  proxySecret: string | undefined;
};

function workspaceAccessPlugin(access: WorkspaceAccess): Plugin {
  return {
    name: "slides-workspace-access",
    configureServer(server) {
      server.middlewares.use(guardWorkspace({ ...access, development: true, logger: server.config.logger }));
    },
    configurePreviewServer(server) {
      if (!existsSync(resolve(server.config.root, server.config.build.outDir, shellDocuments.workspace))) {
        throw new Error("Workspace build is missing. Run the workspace build before starting it.");
      }
      server.middlewares.use(guardWorkspace({ ...access, development: false, logger: server.config.logger }));
    },
  };
}

function shellTitle(heading: string) {
  const { appName } = defaultProductSettings;
  return escapeHtml(formatCopy(defaultPublicContent.copy.titleTemplate, { heading, appName }));
}

/**
 * Writes the default locale and copy into the HTML shells. The page replaces them with the published values
 * once it loads; these cover the first paint and visitors without JavaScript.
 */
function workspaceShellPlugin(): Plugin {
  const { copy, signIn } = defaultPublicContent;
  const values: Readonly<Record<string, string>> = {
    SHELL_LANG: escapeHtml(defaultLocalization.locale),
    SHELL_DIR: defaultLocalization.direction,
    SHELL_THEME_COOKIE: THEME_COOKIE_NAME,
    SHELL_THEME_MODE: defaultAuthorshipTheme.defaultMode,
    SHELL_WORKSPACE_TITLE: shellTitle(copy.workspaceHeading),
    SHELL_SIGN_IN_TITLE: shellTitle(signIn.heading),
    SHELL_SIGN_IN_NOSCRIPT: escapeHtml(signIn.noscriptMessage),
  };
  return {
    name: "slides-workspace-shell",
    transformIndexHtml: {
      order: "pre",
      handler(html, { filename }) {
        return html.replace(/%(SHELL_[A-Z_]+)%/gu, (token, name: string) => {
          const value = values[name];
          if (value === undefined) throw new Error(`${basename(filename)} uses the unknown shell value ${token}.`);
          return value;
        });
      },
    },
  };
}

/** The deployment settings the browser bundle reads. Every value here is public. */
function browserConstants(web: WebEnv, limits: ConsumerLimits["workspaceAccess"]) {
  const constants = {
    __PUBLIC_SITE_ORIGIN__: web.publicSiteOrigin,
    __API_ORIGIN__: web.apiOrigin,
    __CLERK_PUBLISHABLE_KEY__: web.clerkPublishableKey,
    __SIGN_IN_HANDOFF_DEADLINE_MS__: limits.handoffDeadlineMs,
    __SIGN_IN_CLERK_DEADLINE_MS__: limits.clerkRequestDeadlineMs,
    __SHELL_DEADLINE_MS__: limits.shellDeadlineMs,
    __THEME_COOKIE_MAX_AGE_SECONDS__: limits.themeCookieMaxAgeSeconds,
  };
  return Object.fromEntries(Object.entries(constants).map(([name, value]) => [name, JSON.stringify(value)]));
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), [
    "VITE_",
    "APP_PROFILE",
    "APP_ENVIRONMENT",
    "RELEASE_IDENTITY",
    "WORKSPACE_PROXY_SECRET",
    ...deploymentEnv,
  ]);
  const webEnv = parseWebEnv(env);
  const limits = limitsFor("workspaceAccess", parseLimitsEnv(env));
  const release = parseReleaseIdentity(env);
  const proxySecret = parseWorkspaceProxySecretEnv(env);

  return {
    appType: "mpa",
    envPrefix: [],
    define: browserConstants(webEnv, limits),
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
      workspaceShellPlugin(),
      workspaceAccessPlugin({ ...webEnv, limits, release, proxySecret }),
      mode === "analyze" && visualizer(visualizerOptions),
    ],
  };
});
