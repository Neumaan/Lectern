import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import type { Plugin } from "vite";
import configFunction, { visualizerOptions, workspaceHistoryPlugin } from "./vite.config.ts";

afterEach(() => {
  vi.unstubAllEnvs();
});

type Request = { url?: string | undefined; method?: string | undefined; headers: { accept?: string } };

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

function workspacePlugin(config: ReturnType<typeof loadConfig>): Plugin {
  const plugin = config.plugins?.find(
    (candidate) => isPlugin(candidate) && candidate.name === "slides-workspace-history",
  );
  if (!isPlugin(plugin)) throw new Error("Workspace plugin missing.");
  return plugin;
}

function installHook(plugin: Plugin, hook: "configureServer" | "configurePreviewServer", server: unknown) {
  const handler = plugin[hook];
  if (typeof handler !== "function") throw new Error(`Expected ${hook} to be a function.`);
  Reflect.apply(handler, plugin, [server]);
}

function installWorkspaceMiddleware() {
  vi.stubEnv("APP_PROFILE", "local");
  const config = loadConfig();
  const plugin = workspacePlugin(config);
  const installed: unknown[] = [];
  installHook(plugin, "configureServer", {
    middlewares: {
      use(handler: unknown) {
        installed.push(handler);
      },
    },
  });
  expect(installed).toHaveLength(1);
  const handler = installed[0];
  if (typeof handler !== "function") throw new Error("Middleware was not registered.");
  return (request: Request) => {
    let next = 0;
    Reflect.apply(handler, undefined, [request, {}, () => (next += 1)]);
    expect(next).toBe(1);
    return request.url;
  };
}

test("builds the MPA configuration with the workspace history middleware and compiler plugins", () => {
  vi.stubEnv("APP_PROFILE", "local");
  vi.stubEnv("VITE_PUBLIC_SITE_ORIGIN", undefined);
  const config = loadConfig();
  expect(config.appType).toBe("mpa");
  expect(config.envPrefix).toEqual([]);
  expect(config.define).toEqual({
    __PUBLIC_SITE_ORIGIN__: '"http://127.0.0.1:4321"',
    __API_ORIGIN__: '"http://127.0.0.1:3000"',
  });
  expect(config.plugins).toHaveLength(4);
  const first = config.plugins?.[0];
  const second = config.plugins?.[1];
  expect(
    Array.isArray(first) && first.some((plugin) => isPlugin(plugin) && plugin.name === "vite:react-compiler"),
  ).toBe(true);
  expect(
    Array.isArray(second) && second.some((plugin) => isPlugin(plugin) && plugin.name === "@tailwindcss/vite:scan"),
  ).toBe(true);
  expect(config.plugins?.[3]).toBe(false);
  const plugin = config.plugins?.[2];
  expect(plugin).toBe(workspaceHistoryPlugin);
  expect(workspaceHistoryPlugin.name).toBe("slides-workspace-history");
});

test("passes only public origins to a staged browser build", () => {
  vi.stubEnv("APP_ENVIRONMENT", "staging");
  vi.stubEnv("APP_PROFILE", undefined);
  vi.stubEnv("VITE_PUBLIC_SITE_ORIGIN", "https://staging.example.test");
  vi.stubEnv("VITE_API_ORIGIN", "https://api-staging.example.test");
  vi.stubEnv("APP_DATABASE_URL", "test-only-server-value");
  vi.stubEnv("VITE_UNRELATED_VALUE", "test-only-unused-value");
  expect(loadConfig()).toMatchObject({ envPrefix: [] });
  expect(loadConfig().define).toEqual({
    __PUBLIC_SITE_ORIGIN__: '"https://staging.example.test"',
    __API_ORIGIN__: '"https://api-staging.example.test"',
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
  });
  expect(standard.plugins).toHaveLength(4);
  expect(standard.plugins?.[3]).toBe(false);

  vi.stubEnv("VITE_PUBLIC_SITE_ORIGIN", "http://localhost:8080");
  const analyze = loadConfig("analyze");
  expect(analyze.define).toEqual({
    __PUBLIC_SITE_ORIGIN__: '"http://localhost:8080"',
    __API_ORIGIN__: '"http://127.0.0.1:3000"',
  });
  expect(analyze.plugins).toHaveLength(4);
  expect(Object.getOwnPropertyDescriptor(analyze.plugins?.[3], "name")?.value).toBe("visualizer");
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

test("workspace history rewrites /app and HTML document subpaths for GET and HEAD", () => {
  const run = installWorkspaceMiddleware();
  expect(run({ url: "/app", method: "GET", headers: {} })).toBe("/index.html");
  expect(run({ url: "/app", method: "HEAD", headers: {} })).toBe("/index.html");
  expect(run({ url: "/app/child?tab=1", method: "GET", headers: { accept: "text/html" } })).toBe("/index.html");
  expect(run({ url: "/app/", method: "GET", headers: { accept: "text/html,application/xhtml+xml" } })).toBe(
    "/index.html",
  );
  expect(run({ url: "/app/child#hash", method: "HEAD", headers: { accept: "text/html" } })).toBe("/index.html");
});

test("workspace history leaves non-GET/HEAD, asset, and non-workspace requests untouched", () => {
  const run = installWorkspaceMiddleware();
  expect(run({ url: "/app", method: "POST", headers: { accept: "text/html" } })).toBe("/app");
  expect(run({ url: "/app", method: undefined, headers: { accept: "text/html" } })).toBe("/app");
  expect(run({ url: "/app/child", method: "GET", headers: {} })).toBe("/app/child");
  expect(run({ url: "/app/child", method: "GET", headers: { accept: "application/json" } })).toBe("/app/child");
  expect(run({ url: "/help", method: "GET", headers: { accept: "text/html" } })).toBe("/help");
  expect(run({ url: "/app/file.js", method: "GET", headers: { accept: "text/html" } })).toBe("/app/file.js");
  expect(run({ url: "/app/file%2Ejs", method: "GET", headers: { accept: "text/html" } })).toBe("/app/file%2Ejs");
  expect(run({ url: "/app/file%2ejs", method: "GET", headers: { accept: "text/html" } })).toBe("/app/file%2ejs");
  expect(run({ url: "/appx", method: "GET", headers: { accept: "text/html" } })).toBe("/appx");
  expect(run({ url: undefined, method: "GET", headers: { accept: "text/html" } })).toBe(undefined);
  expect(run({ url: "http://%", method: "GET", headers: { accept: "text/html" } })).toBe("http://%");
  expect(run({ url: "http://%", method: "GET", headers: {} })).toBe("http://%");
});

test("preview refuses to start without the workspace build and installs middleware when present", () => {
  vi.stubEnv("APP_PROFILE", "local");
  const config = loadConfig();
  const plugin = workspacePlugin(config);
  const root = mkdtempSync(join(tmpdir(), "slides-web-preview-"));
  try {
    const missing = {
      config: { root, build: { outDir: "dist" } },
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
      config: { root, build: { outDir: "dist" } },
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
