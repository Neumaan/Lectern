import { existsSync } from "node:fs";
import { basename, resolve } from "node:path";
import {
  defaultLocalization,
  defaultProductSettings,
  defaultPublicContent,
  formatCopy,
  limitEnvName,
  limitsFor,
  parseLimitsEnv,
  parseReleaseIdentity,
  parseWebEnv,
  type ConsumerLimits,
  type LimitsConfig,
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

/** The workspace access deadlines are deployment settings, tuned through the env vars named after them. */
const workspaceAccessLimits = [
  "signInSessionDeadlineMs",
  "sessionExchangeDeadlineMs",
  "sessionCheckDeadlineMs",
  "signInShellDeadlineMs",
  "signInClerkDeadlineMs",
] as const satisfies readonly (keyof LimitsConfig)[];
const deploymentEnv = workspaceAccessLimits.map(limitEnvName);

type WorkspaceAccess = {
  apiOrigin: string;
  limits: ConsumerLimits["workspaceAccess"];
  release: string | undefined;
};

function workspaceAccessPlugin({ apiOrigin, limits, release }: WorkspaceAccess): Plugin {
  return {
    name: "slides-workspace-access",
    configureServer(server) {
      server.middlewares.use(
        guardWorkspace({ apiOrigin, development: true, limits, logger: server.config.logger, release }),
      );
    },
    configurePreviewServer(server) {
      if (!existsSync(resolve(server.config.root, server.config.build.outDir, shellDocuments.workspace))) {
        throw new Error("Workspace build is missing. Run the workspace build before starting it.");
      }
      server.middlewares.use(
        guardWorkspace({ apiOrigin, development: false, limits, logger: server.config.logger, release }),
      );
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

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), [
    "VITE_",
    "APP_PROFILE",
    "APP_ENVIRONMENT",
    "RELEASE_IDENTITY",
    ...deploymentEnv,
  ]);
  const webEnv = parseWebEnv(env);
  const limits = limitsFor("workspaceAccess", parseLimitsEnv(env));
  const release = parseReleaseIdentity(env);

  return {
    appType: "mpa",
    envPrefix: [],
    define: {
      __PUBLIC_SITE_ORIGIN__: JSON.stringify(webEnv.publicSiteOrigin),
      __API_ORIGIN__: JSON.stringify(webEnv.apiOrigin),
      __CLERK_PUBLISHABLE_KEY__: JSON.stringify(webEnv.clerkPublishableKey),
      __SIGN_IN_HANDOFF_DEADLINE_MS__: JSON.stringify(limits.handoffDeadlineMs),
      __SIGN_IN_CLERK_DEADLINE_MS__: JSON.stringify(limits.clerkRequestDeadlineMs),
      __SHELL_DEADLINE_MS__: JSON.stringify(limits.shellDeadlineMs),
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
      workspaceShellPlugin(),
      workspaceAccessPlugin({ apiOrigin: webEnv.apiOrigin, limits, release }),
      mode === "analyze" && visualizer(visualizerOptions),
    ],
  };
});
