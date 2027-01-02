import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "astro";
import { defaultProductSettings, defaultPublicContent } from "@acme/config";
import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

test("the build rejects an invalid workspace link", async () => {
  const fixture = await mkdtemp(join(tmpdir(), "slides-site-invalid-"));
  const config = {
    root: import.meta.dirname,
    outDir: join(fixture, "dist"),
    cacheDir: join(fixture, "astro-cache"),
    vite: { cacheDir: join(fixture, "vite-cache") },
  };
  vi.stubEnv("APP_PROFILE", "local");
  vi.stubEnv("PUBLIC_WORKSPACE_URL", "invalid-workspace-url");
  try {
    await expect(build({ ...config, logLevel: "silent" })).rejects.toThrow("PUBLIC_WORKSPACE_URL");
  } finally {
    vi.unstubAllEnvs();
    await rm(fixture, { recursive: true, force: true });
  }
}, 60_000);

test("pins the Starlight shell, workspace link default, and strict preview ports", async () => {
  vi.stubEnv("APP_PROFILE", "local");
  const loaded = await import("./astro.config.mjs");
  const config = loaded.default;
  expect(config.site).toBe("http://site.workspace.localhost:4321");
  expect(config.prefetch).toBe(false);
  expect(config.vite).toEqual({
    plugins: [expect.objectContaining({ name: "site-native-markdown", enforce: "pre" })],
    define: {
      __RUNTIME_CONFIG_DEADLINE_MS__: "8000",
      __BUILT_TITLE_TEMPLATE__: JSON.stringify(defaultPublicContent.copy.titleTemplate),
    },
    server: { strictPort: true },
    preview: { strictPort: true },
  });
  const integrations = config.integrations ?? [];
  expect(integrations).toHaveLength(2);
  const publicContent = integrations[1];
  expect(publicContent && !Array.isArray(publicContent) ? publicContent.name : undefined).toBe(
    "site-public-content-routes",
  );
  const integration = integrations[0];
  expect(integration && !Array.isArray(integration) ? integration.name : undefined).toBe("@astrojs/starlight");
  const { locales, ...options } = loaded.starlightOptions;
  expect(options).toEqual({
    title: "Lectern",
    customCss: ["@acme/ui/tokens.css"],
    expressiveCode: false,
    favicon: "/favicon.png",
    pagefind: true,
    components: {
      Head: join(import.meta.dirname, "src", "components", "RuntimeHead.astro"),
      Footer: join(import.meta.dirname, "src", "components", "StarlightFooter.astro"),
      ThemeProvider: join(import.meta.dirname, "src", "components", "StarlightThemeProvider.astro"),
      ThemeSelect: join(import.meta.dirname, "src", "components", "SiteThemeSwitch.astro"),
    },
  });
  expect({ lang: locales.root.lang, dir: locales.root.dir }).toEqual({ lang: "en-US", dir: "ltr" });
});

test("declares the optional PUBLIC_WORKSPACE_URL server env contract", async () => {
  vi.stubEnv("APP_PROFILE", "local");
  const config = (await import("./astro.config.mjs")).default;
  const schema = config.env?.schema;
  const workspace = schema && "PUBLIC_WORKSPACE_URL" in schema ? schema["PUBLIC_WORKSPACE_URL"] : undefined;
  expect(workspace).toEqual({
    type: "string",
    context: "server",
    access: "public",
    optional: true,
    default: "http://workspace.localhost:5173/app",
    url: true,
    startsWith: "http",
  });
});

test("defaults the local API origin to the local stack", async () => {
  vi.stubEnv("APP_PROFILE", "local");
  const local = (await import("./astro.config.mjs")).default.env?.schema;
  expect(local && "PUBLIC_API_ORIGIN" in local ? local["PUBLIC_API_ORIGIN"] : undefined).toEqual({
    type: "string",
    context: "client",
    access: "public",
    url: true,
    default: "http://127.0.0.1:3000",
  });
});

test("takes the product name and favicon from the build's settings", async () => {
  vi.stubEnv("APP_PROFILE", "local");
  vi.stubEnv(
    "PRODUCT_SETTINGS_JSON",
    JSON.stringify({
      appName: "Studio",
      artifactTypes: [{ key: "slides", label: "Slides", available: true }],
      branding: { faviconUrl: "https://cdn.example.test/studio.svg" },
    }),
  );
  const { starlightOptions } = await import("./astro.config.mjs");
  expect(starlightOptions.title).toBe("Studio");
  expect(starlightOptions.favicon).toBe("https://cdn.example.test/studio.svg");
});

test("builds in any locale the config accepts, naming it by its base language", async () => {
  for (const locale of ["en-US", "en-u-ca-gregory", "ja-JP-u-ca-japanese", "ar"]) {
    vi.resetModules();
    vi.stubEnv("APP_PROFILE", "local");
    vi.stubEnv(
      "PRODUCT_SETTINGS_JSON",
      JSON.stringify({
        appName: "Studio",
        artifactTypes: [{ key: "slides", label: "Slides", available: true }],
        localization: { locale },
      }),
    );
    const { root } = (await import("./astro.config.mjs")).starlightOptions.locales;
    expect(root.lang).toBe(locale);
    expect(root.label.trim()).not.toBe("");
    // The label names the language without the Unicode extension.
    expect(root.label).not.toMatch(/-u-|gregory|japanese/u);
  }
});

test("uses PUBLIC_SITE_ORIGIN for the canonical URL and rejects other protocols", async () => {
  vi.stubEnv("APP_PROFILE", "local");
  vi.stubEnv("PUBLIC_SITE_ORIGIN", "https://slides.example/");
  const loaded = await import("./astro.config.mjs");
  expect(loaded.default.site).toBe("https://slides.example/");
  vi.resetModules();
  vi.stubEnv("PUBLIC_SITE_ORIGIN", "ftp://slides.example");
  await expect(import("./astro.config.mjs")).rejects.toThrow();
  vi.resetModules();
  vi.stubEnv("PUBLIC_SITE_ORIGIN", "https://slides.example/docs");
  expect((await import("./astro.config.mjs")).default.site).toBe("https://slides.example/docs");
  for (const origin of ["xhttp://slides.example", "httpsfoo://slides.example"]) {
    vi.resetModules();
    vi.stubEnv("PUBLIC_SITE_ORIGIN", origin);
    await expect(import("./astro.config.mjs")).rejects.toThrow();
  }
});

test("validates PUBLIC_WORKSPACE_URL strictly as an HTTP(S) URL", async () => {
  vi.stubEnv("APP_PROFILE", "local");
  vi.stubEnv("PUBLIC_WORKSPACE_URL", "https://slides.example/app");
  const loaded = await import("./astro.config.mjs");
  expect(loaded.default.site).toBe("http://site.workspace.localhost:4321");
  for (const workspaceUrl of [
    "xhttp://slides.example",
    "httpsfoo://slides.example",
    "ftp://slides.example",
    "javascript:alert(1)",
  ]) {
    vi.resetModules();
    vi.stubEnv("PUBLIC_WORKSPACE_URL", workspaceUrl);
    await expect(import("./astro.config.mjs")).rejects.toThrow("PUBLIC_WORKSPACE_URL");
  }
});

test("omits the canonical site that would generate a staging sitemap", async () => {
  vi.stubEnv("APP_PROFILE", "production");
  vi.stubEnv("APP_ENVIRONMENT", "staging");
  vi.stubEnv("PUBLIC_SITE_ORIGIN", "https://staging.example.test");
  vi.stubEnv("PUBLIC_WORKSPACE_URL", "https://app-staging.example.test/app");
  vi.stubEnv("PRODUCT_SETTINGS_JSON", JSON.stringify(defaultProductSettings));
  const { default: config } = await import("./astro.config.mjs");
  expect(config.site).toBeUndefined();
});
