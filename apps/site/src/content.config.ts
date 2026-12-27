import { docsSchema, i18nSchema } from "@astrojs/starlight/schema";
import { defineCollection } from "astro:content";
import { builtSettings } from "./built-settings.ts";
import { siteDocsLoader, siteTranslations } from "./content-loaders.ts";

const { content, localization } = builtSettings;

export const collections = {
  docs: defineCollection({ loader: siteDocsLoader(content), schema: docsSchema() }),
  i18n: defineCollection({ loader: () => siteTranslations(content, localization), schema: i18nSchema() }),
};
