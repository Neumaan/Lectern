/** Pure SEO, canonical URL, Open Graph, JSON-LD, and route-indexability helpers. */

import { APP_ROUTES, marketingSettingsFor, projectPublicContent, type ProductSettings } from "@acme/config";

export type SearchMetadataEntry = ReturnType<typeof marketingSettingsFor>["searchMetadata"][number];

export const PUBLIC_INDEXABLE_ROUTES = [
  "/",
  "/features",
  "/pricing",
  "/templates",
  "/examples",
  APP_ROUTES.help,
  "/changelog",
  "/contact",
  "/legal/terms",
  "/legal/privacy",
  "/legal/refunds",
] as const;
export const EXCLUDED_ROUTES = [
  APP_ROUTES.workspace,
  "/admin",
  APP_ROUTES.signIn,
  "/sign-up",
  "/sign-out",
  "/internal",
  "/readyz",
  "/s/",
] as const;

export type RouteClassification = "indexable" | "excluded";

/** Normalizes a pathname by removing query/hash and trailing slash (except root `/`). */
export function normalizePathname(pathname: string): string {
  const raw = pathname.split(/[?#]/u)[0] ?? "/";
  const withLeadingSlash = raw.startsWith("/") ? raw : `/${raw}`;
  if (withLeadingSlash === "/") return "/";
  return withLeadingSlash.replace(/\/+$/u, "") || "/";
}

function matchesExcludedPrefix(normalized: string, prefix: string): boolean {
  if (prefix.endsWith("/")) {
    return normalized.startsWith(prefix) || normalized === prefix.slice(0, -1);
  }
  return normalized === prefix || normalized.startsWith(`${prefix}/`);
}

function isExcludedRoute(normalized: string): boolean {
  return EXCLUDED_ROUTES.some((prefix) => matchesExcludedPrefix(normalized, prefix));
}

/** Classifies a route as indexable or excluded for sitemaps and crawler checks. */
export function classifyRoute(
  pathname: string,
  options: { readonly published?: boolean; readonly staging?: boolean } = {},
): RouteClassification {
  if (options.staging === true || options.published === false) return "excluded";
  const normalized = normalizePathname(pathname);
  if (isExcludedRoute(normalized)) return "excluded";
  return PUBLIC_INDEXABLE_ROUTES.some((route) => route === normalized) ? "indexable" : "excluded";
}

/** Builds a normalized canonical URL, or returns `undefined` on staging or missing/invalid origin. */
export function normalizeCanonicalUrl(
  siteOrigin: string | undefined,
  pathname: string,
  staging: boolean,
): string | undefined {
  if (staging || !siteOrigin) return undefined;
  const originUrl = URL.parse(siteOrigin);
  if (!originUrl || (originUrl.protocol !== "https:" && originUrl.protocol !== "http:")) return undefined;
  return `${originUrl.origin}${normalizePathname(pathname)}`;
}

export interface PageMetadataInput {
  readonly pathname: string;
  readonly fallbackTitle: string;
  readonly fallbackDescription: string;
  readonly searchMetadata?: readonly SearchMetadataEntry[] | undefined;
  readonly appName?: string | undefined;
  readonly siteOrigin?: string | undefined;
  readonly staging?: boolean | undefined;
  readonly published?: boolean | undefined;
  readonly socialImage?: string | undefined;
}

export interface ResolvedPageMetadata {
  readonly title: string;
  readonly description: string;
  readonly canonicalUrl: string | undefined;
  readonly robots: "index, follow" | "noindex, nofollow";
  readonly openGraph: {
    readonly title: string;
    readonly description: string;
    readonly type: "website";
    readonly siteName: string;
    readonly url: string | undefined;
    readonly image: string | undefined;
  };
  readonly twitter: {
    readonly card: "summary" | "summary_large_image";
    readonly title: string;
    readonly description: string;
    readonly image: string | undefined;
  };
}

function resolveImageUrl(image: string | undefined, siteOrigin: string | undefined): string | undefined {
  if (!image) return undefined;
  if (image.startsWith("https://") || image.startsWith("http://")) return image;
  if (!siteOrigin) return undefined;
  return URL.parse(image, siteOrigin)?.href;
}

function findMetadataOverride(
  entries: readonly SearchMetadataEntry[] | undefined,
  normalizedPath: string,
): SearchMetadataEntry | undefined {
  return entries?.find((entry) => entry.page === normalizedPath);
}

function buildOpenGraph(
  meta: { readonly title: string; readonly description: string; readonly siteName: string },
  url: string | undefined,
  image: string | undefined,
): ResolvedPageMetadata["openGraph"] {
  return {
    title: meta.title,
    description: meta.description,
    type: "website",
    siteName: meta.siteName,
    url,
    image,
  };
}

function buildTwitter(
  title: string,
  description: string,
  image: string | undefined,
): ResolvedPageMetadata["twitter"] {
  return { card: image ? "summary_large_image" : "summary", title, description, image };
}

function resolveOverrideFields(input: PageMetadataInput, override: SearchMetadataEntry | undefined) {
  return {
    title: override?.title ?? input.fallbackTitle,
    description: override?.description ?? input.fallbackDescription,
    siteName: input.appName ?? input.fallbackTitle,
    rawImage: override?.socialImage ?? input.socialImage,
  };
}

/** Resolves complete SEO metadata using marketing searchMetadata overrides when present. */
export function resolvePageMetadata(input: PageMetadataInput): ResolvedPageMetadata {
  const normalizedPath = normalizePathname(input.pathname);
  const staging = input.staging === true;
  const published = input.published !== false;
  const { title, description, siteName, rawImage } = resolveOverrideFields(
    input,
    findMetadataOverride(input.searchMetadata, normalizedPath),
  );
  const canonicalUrl = published ? normalizeCanonicalUrl(input.siteOrigin, normalizedPath, staging) : undefined;
  const image = resolveImageUrl(rawImage, input.siteOrigin);

  return {
    title,
    description,
    canonicalUrl,
    robots: !staging && published ? "index, follow" : "noindex, nofollow",
    openGraph: buildOpenGraph({ title, description, siteName }, canonicalUrl, image),
    twitter: buildTwitter(title, description, image),
  };
}

function buildSchemaObject(
  type: "WebSite" | "WebPage",
  input: { readonly name: string; readonly description: string; readonly url: string },
): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": type,
    name: input.name,
    description: input.description,
    url: input.url,
  };
}

export function buildWebSiteJsonLd(input: {
  readonly name: string;
  readonly description: string;
  readonly url: string;
}): Record<string, unknown> {
  return buildSchemaObject("WebSite", input);
}

type SchemaPageInput = { readonly name: string; readonly description: string; readonly url: string };

export function buildWebPageJsonLd(input: SchemaPageInput): Record<string, unknown> {
  return buildSchemaObject("WebPage", input);
}

function resolvePublicMarketing(settings: ProductSettings) {
  const marketing = marketingSettingsFor(settings);
  return projectPublicContent({ ...settings, marketing: settings.marketing ?? {} }).marketing ?? marketing;
}

export function resolveSitePageContext(input: {
  readonly settings: ProductSettings;
  readonly pathname: string;
  readonly fallbackTitle: string;
  readonly fallbackDescription: string;
  readonly appName: string;
  readonly siteOrigin: string | undefined;
  readonly staging: boolean;
  readonly published?: boolean | undefined;
}) {
  const { settings, ...pageInput } = input;
  const visibleMarketing = resolvePublicMarketing(settings);
  const explicitSearchMetadata = settings.marketing?.searchMetadata;
  const meta = resolvePageMetadata({ ...pageInput, searchMetadata: explicitSearchMetadata });
  const url = meta.canonicalUrl ?? input.siteOrigin;
  const jsonLd = url ? buildWebPageJsonLd({ name: meta.title, description: meta.description, url }) : undefined;
  const layoutProps = {
    title: meta.title,
    description: meta.description,
    pathname: input.pathname,
    ...(input.published === undefined ? {} : { published: input.published }),
    marketing: visibleMarketing,
    explicitSearchMetadata,
    ...(meta.openGraph.image === undefined ? {} : { socialImage: meta.openGraph.image }),
    ...(jsonLd === undefined ? {} : { jsonLd }),
  };
  return { visibleMarketing, explicitSearchMetadata, meta, jsonLd, layoutProps };
}

export function buildSoftwareApplicationJsonLd(input: {
  readonly name: string;
  readonly description: string;
  readonly url: string;
  readonly offers?: readonly { readonly name: string; readonly price: string; readonly priceCurrency: string }[];
}): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: input.name,
    description: input.description,
    url: input.url,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    ...(input.offers && input.offers.length > 0
      ? {
          offers: input.offers.map((offer) => ({
            "@type": "Offer",
            name: offer.name,
            price: offer.price,
            priceCurrency: offer.priceCurrency,
          })),
        }
      : {}),
  };
}

export function buildFaqPageJsonLd(
  items: readonly { readonly question: string; readonly answer: string }[],
): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };
}

/**
 * Safely serializes JSON-LD for embedding inside a `<script type="application/ld+json">` tag.
 * Escapes `<`, `\u2028`, and `\u2029` so untrusted text can never break out of the script element.
 */
export function serializeJsonLd(data: Record<string, unknown> | readonly Record<string, unknown>[]): string {
  return JSON.stringify(data)
    .replaceAll("<", "\\u003c")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");
}
