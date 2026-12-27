import starlight from "@astrojs/starlight";
import { defineConfig, envField } from "astro/config";
import { localOrigins } from "@acme/config";
import { fileURLToPath } from "node:url";
import { loadPublicSiteEnv } from "./src/env.ts";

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
  pagefind: false,
  components: { Head: fileURLToPath(new URL("./src/components/RuntimeHead.astro", import.meta.url)) },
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
  integrations: [starlight(starlightOptions)],
  vite: {
    define: { __RUNTIME_CONFIG_DEADLINE_MS__: JSON.stringify(settings.runtimeConfigDeadlineMs) },
    server: { strictPort: true },
    preview: { strictPort: true },
  },
});
