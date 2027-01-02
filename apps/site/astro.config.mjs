import starlight from "@astrojs/starlight";
import { defineConfig, envField } from "astro/config";
import { localOrigins } from "@acme/config";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadPublicSiteEnv } from "./src/env.ts";
import { publicContentRoutes } from "./src/lib/public-content-routes.ts";

const settings = loadPublicSiteEnv();
const { locale, direction } = settings.localization;
// DisplayNames rejects Unicode extensions such as -u-ca-japanese, so the label names the base language.
const { baseName } = new Intl.Locale(locale);

export const starlightOptions = {
  title: settings.branding.appName,
  customCss: ["@acme/ui/tokens.css"],
  expressiveCode: false,
  favicon: settings.branding.faviconUrl,
  // One root locale in the build's language. Starlight shows the label only when a site has several locales.
  locales: {
    root: {
      label: new Intl.DisplayNames([baseName], { type: "language" }).of(baseName) ?? baseName,
      lang: locale,
      dir: direction,
    },
  },
  pagefind: true,
  components: {
    Head: fileURLToPath(new URL("./src/components/RuntimeHead.astro", import.meta.url)),
    Footer: fileURLToPath(new URL("./src/components/StarlightFooter.astro", import.meta.url)),
    ThemeProvider: fileURLToPath(new URL("./src/components/StarlightThemeProvider.astro", import.meta.url)),
    ThemeSelect: fileURLToPath(new URL("./src/components/SiteThemeSwitch.astro", import.meta.url)),
  },
};

export default defineConfig({
  ...(settings.staging ? {} : { site: settings.siteOrigin }),
  outDir: "./dist/public-site",
  prefetch: false,
  env: {
    schema: {
      PUBLIC_API_ORIGIN: envField.string({
        context: "client",
        access: "public",
        url: true,
        ...(settings.profile === "local" ? { default: localOrigins.api } : {}),
      }),
      PUBLIC_WORKSPACE_URL: envField.string({
        context: "server",
        access: "public",
        optional: true,
        default: settings.workspaceUrl,
        url: true,
        startsWith: "http",
      }),
    },
  },
  integrations: [starlight(starlightOptions), publicContentRoutes],
  vite: {
    plugins: [
      {
        name: "site-native-markdown",
        enforce: "pre",
        applyToEnvironment: (environment) => environment.name === "prerender",
        async resolveId(id, importer) {
          if (id !== "satteri") return null;
          // Keep the native package at its installed location, where it can resolve its platform binary.
          const resolved = await this.resolve(id, importer, { skipSelf: true });
          return resolved && { id: pathToFileURL(resolved.id).href, external: true };
        },
      },
    ],
    define: {
      __RUNTIME_CONFIG_DEADLINE_MS__: JSON.stringify(settings.runtimeConfigDeadlineMs),
      // The title template the page keeps when the published copy does not load.
      __BUILT_TITLE_TEMPLATE__: JSON.stringify(settings.content.copy.titleTemplate),
    },
    server: { strictPort: true },
    preview: { strictPort: true },
  },
});
