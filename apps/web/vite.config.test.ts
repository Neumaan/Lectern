import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import type { Plugin } from "vite";
import configFunction, { visualizerOptions } from "./vite.config.ts";

afterEach(() => {
  vi.unstubAllEnvs();
});

function loadConfig(mode = "test") {
  return configFunction({
    command: mode === "analyze" ? "build" : "serve",
    mode,
    isSsrBuild: false,
    isPreview: false,
  });
}

function isPlugin(candidate: unknown): candidate is Plugin {
  return (
    typeof candidate === "object" &&
    candidate !== null &&
    !Array.isArray(candidate) &&
    !(candidate instanceof Promise) &&
    typeof Object.getOwnPropertyDescriptor(candidate, "name")?.value === "string"
  );
}

function namedPlugin(config: ReturnType<typeof loadConfig>, name: string): Plugin {
  const plugin = config.plugins?.find((candidate) => isPlugin(candidate) && candidate.name === name);
  if (!isPlugin(plugin)) throw new Error(`${name} plugin missing.`);
  return plugin;
}

function workspacePlugin(config: ReturnType<typeof loadConfig>): Plugin {
  return namedPlugin(config, "slides-workspace-access");
}

function installHook(plugin: Plugin, hook: "configureServer" | "configurePreviewServer", server: unknown) {
  const handler = plugin[hook];
  if (typeof handler !== "function") throw new Error(`Expected ${hook} to be a function.`);
  Reflect.apply(handler, plugin, [server]);
}

const stagingClerkKey = `pk_test_${btoa("clerk.staging.example.test$")}`;

test("builds the MPA configuration with the workspace history middleware and compiler plugins", () => {
  vi.stubEnv("APP_PROFILE", "local");
  vi.stubEnv("VITE_PUBLIC_SITE_ORIGIN", undefined);
  const config = loadConfig();
  expect(config.appType).toBe("mpa");
  expect(config.envPrefix).toEqual([]);
  expect(config.define).toEqual({
    __PUBLIC_SITE_ORIGIN__: '"http://site.workspace.localhost:4321"',
    __API_ORIGIN__: '"http://127.0.0.1:3000"',
    __CLERK_PUBLISHABLE_KEY__: JSON.stringify(`pk_test_${btoa("clerk.lectern.test$")}`),
    __SIGN_IN_HANDOFF_DEADLINE_MS__: "5000",
    __SIGN_IN_CLERK_DEADLINE_MS__: "5000",
    __SHELL_DEADLINE_MS__: "3000",
    __THEME_COOKIE_MAX_AGE_SECONDS__: "31536000",
  });
  expect(config.build?.rolldownOptions?.input).toEqual({
    workspace: resolve(import.meta.dirname, "index.html"),
    signIn: resolve(import.meta.dirname, "sign-in.html"),
  });
  expect(config.plugins).toHaveLength(5);
  const first = config.plugins?.[0];
  const second = config.plugins?.[1];
  expect(
    Array.isArray(first) && first.some((plugin) => isPlugin(plugin) && plugin.name === "vite:react-compiler"),
  ).toBe(true);
  expect(
    Array.isArray(second) && second.some((plugin) => isPlugin(plugin) && plugin.name === "@tailwindcss/vite:scan"),
  ).toBe(true);
  expect(config.plugins?.[4]).toBe(false);
  expect(workspacePlugin(config).name).toBe("slides-workspace-access");
});

test("passes only public origins to a staged browser build", () => {
  vi.stubEnv("APP_ENVIRONMENT", "staging");
  vi.stubEnv("APP_PROFILE", undefined);
  vi.stubEnv("VITE_PUBLIC_SITE_ORIGIN", "https://staging.example.test");
  vi.stubEnv("VITE_API_ORIGIN", "https://api-staging.example.test");
  vi.stubEnv("VITE_CLERK_PUBLISHABLE_KEY", stagingClerkKey);
  vi.stubEnv("APP_DATABASE_URL", "test-only-server-value");
  vi.stubEnv("VITE_UNRELATED_VALUE", "test-only-unused-value");
  vi.stubEnv("WORKSPACE_PROXY_SECRET", "test-only-workspace-proxy-secret-0001");
  expect(() => loadConfig()).toThrow("Invalid RELEASE_IDENTITY");
  vi.stubEnv("RELEASE_IDENTITY", "5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e");
  expect(loadConfig()).toMatchObject({ envPrefix: [] });
  expect(loadConfig().define).toEqual({
    __PUBLIC_SITE_ORIGIN__: '"https://staging.example.test"',
    __API_ORIGIN__: '"https://api-staging.example.test"',
    __CLERK_PUBLISHABLE_KEY__: JSON.stringify(stagingClerkKey),
    __SIGN_IN_HANDOFF_DEADLINE_MS__: "5000",
    __SIGN_IN_CLERK_DEADLINE_MS__: "5000",
    __SHELL_DEADLINE_MS__: "3000",
    __THEME_COOKIE_MAX_AGE_SECONDS__: "31536000",
  });
  vi.stubEnv("VITE_API_ORIGIN", "http://api-staging.example.test");
  expect(() => loadConfig()).toThrow("Invalid VITE_API_ORIGIN");
});

test("normalizes a configured public site origin and adds the analyzer for analyze builds", () => {
  vi.stubEnv("APP_PROFILE", "local");
  vi.stubEnv("VITE_PUBLIC_SITE_ORIGIN", "https://slides.example/");
  const standard = loadConfig();
  expect(standard.define).toEqual({
    __PUBLIC_SITE_ORIGIN__: '"https://slides.example"',
    __API_ORIGIN__: '"http://127.0.0.1:3000"',
    __CLERK_PUBLISHABLE_KEY__: JSON.stringify(`pk_test_${btoa("clerk.lectern.test$")}`),
    __SIGN_IN_HANDOFF_DEADLINE_MS__: "5000",
    __SIGN_IN_CLERK_DEADLINE_MS__: "5000",
    __SHELL_DEADLINE_MS__: "3000",
    __THEME_COOKIE_MAX_AGE_SECONDS__: "31536000",
  });
  expect(standard.plugins).toHaveLength(5);
  expect(standard.plugins?.[4]).toBe(false);

  vi.stubEnv("VITE_PUBLIC_SITE_ORIGIN", "http://localhost:8080");
  const analyze = loadConfig("analyze");
  expect(analyze.define).toEqual({
    __PUBLIC_SITE_ORIGIN__: '"http://localhost:8080"',
    __API_ORIGIN__: '"http://127.0.0.1:3000"',
    __CLERK_PUBLISHABLE_KEY__: JSON.stringify(`pk_test_${btoa("clerk.lectern.test$")}`),
    __SIGN_IN_HANDOFF_DEADLINE_MS__: "5000",
    __SIGN_IN_CLERK_DEADLINE_MS__: "5000",
    __SHELL_DEADLINE_MS__: "3000",
    __THEME_COOKIE_MAX_AGE_SECONDS__: "31536000",
  });
  expect(analyze.plugins).toHaveLength(5);
  expect(Object.getOwnPropertyDescriptor(analyze.plugins?.[4], "name")?.value).toBe("visualizer");
  expect(visualizerOptions).toEqual({
    filename: "../../reports/bundle/workspace.html",
    gzipSize: true,
  });
});

test.each([
  "",
  "https://slides.example/path",
  "https://user@slides.example",
  "https://user:pass@slides.example",
  "https://slides.example/?q=1",
  "https://slides.example/#hash",
  "ftp://slides.example",
  "xhttp://slides.example",
  "httpsfoo://slides.example",
  "not a url",
])("rejects an invalid public site origin: %s", (origin) => {
  vi.stubEnv("APP_PROFILE", "local");
  vi.stubEnv("VITE_PUBLIC_SITE_ORIGIN", origin);
  expect(() => loadConfig()).toThrow("Invalid VITE_PUBLIC_SITE_ORIGIN. Must be an HTTP or HTTPS origin.");
});

test("preview refuses to start without the workspace build and installs middleware when present", () => {
  vi.stubEnv("APP_PROFILE", "local");
  const config = loadConfig();
  const plugin = workspacePlugin(config);
  const root = mkdtempSync(join(tmpdir(), "slides-web-preview-"));
  try {
    const missing = {
      config: { root, build: { outDir: "dist" }, logger: { warn() {} } },
      middlewares: { use() {} },
    };
    expect(() => installHook(plugin, "configurePreviewServer", missing)).toThrow(
      "Workspace build is missing. Run the workspace build before starting it.",
    );
    mkdirSync(join(root, "dist"), { recursive: true });
    expect(() => installHook(plugin, "configurePreviewServer", missing)).toThrow(
      "Workspace build is missing. Run the workspace build before starting it.",
    );
    writeFileSync(join(root, "dist", "index.html"), "<!doctype html>");
    const installed: unknown[] = [];
    installHook(plugin, "configurePreviewServer", {
      config: { root, build: { outDir: "dist" }, logger: { warn() {} } },
      middlewares: {
        use(handler: unknown) {
          installed.push(handler);
        },
      },
    });
    expect(installed).toHaveLength(1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("gives the sign-in hand-off the deployment's workspace access deadline", () => {
  vi.stubEnv("APP_PROFILE", "local");
  vi.stubEnv("SIGN_IN_SESSION_DEADLINE_MS", "7000");
  vi.stubEnv("SIGN_IN_SHELL_DEADLINE_MS", "4000");
  vi.stubEnv("THEME_COOKIE_MAX_AGE_SECONDS", "86400");
  expect(loadConfig().define).toMatchObject({
    __SIGN_IN_HANDOFF_DEADLINE_MS__: "7000",
    __SHELL_DEADLINE_MS__: "4000",
    __THEME_COOKIE_MAX_AGE_SECONDS__: "86400",
  });
  vi.stubEnv("SIGN_IN_SESSION_DEADLINE_MS", "60000");
  expect(() => loadConfig()).toThrow("Invalid SIGN_IN_SESSION_DEADLINE_MS. Supply an integer from 500 to 30000.");
});

test("bounds the browser's sign-in provider requests by the browser's own Clerk deadline", () => {
  vi.stubEnv("APP_PROFILE", "local");
  vi.stubEnv("CLERK_DEADLINE_MS", "1200");
  vi.stubEnv("SIGN_IN_CLERK_DEADLINE_MS", "8000");
  expect(loadConfig().define).toMatchObject({ __SIGN_IN_CLERK_DEADLINE_MS__: "8000" });
  vi.stubEnv("SIGN_IN_CLERK_DEADLINE_MS", "20000");
  expect(() => loadConfig()).toThrow("Invalid SIGN_IN_CLERK_DEADLINE_MS. Supply an integer from 1000 to 15000.");
});

function transformShell(config: ReturnType<typeof loadConfig>, html: string, document: string) {
  const hook = namedPlugin(config, "slides-workspace-shell").transformIndexHtml;
  if (typeof hook !== "object" || hook === null || !("handler" in hook)) throw new Error("Expected an HTML hook.");
  const filename = resolve(import.meta.dirname, document);
  return String(Reflect.apply(hook.handler, undefined, [html, { filename, path: `/${document}` }]));
}

function shellHtml(config: ReturnType<typeof loadConfig>, document: string) {
  return transformShell(config, readFileSync(resolve(import.meta.dirname, document), "utf8"), document);
}

test("builds the HTML shells with the default locale, direction, titles and sign-in notice", () => {
  vi.stubEnv("APP_PROFILE", "local");
  const config = loadConfig();
  const workspace = shellHtml(config, "index.html");
  expect(workspace).toContain('<html lang="en-US" dir="ltr">');
  expect(workspace).toContain("<title>Workspace | Lectern</title>");
  expect(workspace).not.toContain("%SHELL_");
  const signIn = shellHtml(config, "sign-in.html");
  expect(signIn).toContain('<html lang="en-US" dir="ltr">');
  expect(signIn).toContain("<title>Sign in | Lectern</title>");
  expect(signIn).toContain(
    "<noscript>Sign-in needs JavaScript. Turn it on in your browser, then reload this page.</noscript>",
  );
  expect(signIn).not.toContain("%SHELL_");
});

test("refuses an HTML shell that names an unknown shell value", () => {
  vi.stubEnv("APP_PROFILE", "local");
  expect(() => transformShell(loadConfig(), "<title>%SHELL_TYPO%</title>", "extra.html")).toThrow(
    "extra.html uses the unknown shell value %SHELL_TYPO%.",
  );
});
