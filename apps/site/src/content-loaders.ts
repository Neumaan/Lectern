import { APP_ROUTES, PUBLIC_SITE_ROUTE_METADATA, publicSiteRouteSchema, type PublicContent } from "@acme/config";
import { docsLoader } from "@astrojs/starlight/loaders";
import type { Loader } from "astro/loaders";

/** The language tag Starlight gives the site when no `locales` are configured. */
const starlightLang = "en";

/** The title and description of a site route's docs entry come from the copy, so the frontmatter has none. */
export function routeFrontmatter(id: string, content: PublicContent): { title?: string; description?: string } {
  const route = publicSiteRouteSchema.safeParse(id === "index" ? APP_ROUTES.home : `/${id}`);
  if (!route.success) return {};
  const keys = PUBLIC_SITE_ROUTE_METADATA[route.data];
  return { title: content.copy[keys.titleKey], description: content.copy[keys.descKey] };
}

export function siteDocsLoader(content: PublicContent): Loader {
  const docs = docsLoader();
  // The glob loader keeps a cached entry while its digest is unchanged, so the digest covers the copy too.
  const copy = JSON.stringify(content.copy);
  return {
    name: "site-docs-loader",
    load: (context) =>
      docs.load({
        ...context,
        generateDigest: (data) => context.generateDigest({ copy, data }),
        parseData: (props) =>
          context.parseData({ ...props, data: { ...props.data, ...routeFrontmatter(props.id, content) } }),
      }),
  };
}

/** Starlight's UI strings that the copy owns. */
export function siteTranslations(content: PublicContent) {
  return [{ id: starlightLang, "404.text": content.copy.notFoundSiteMessage }];
}
