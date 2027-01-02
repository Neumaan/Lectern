import { defaultProductSettings } from "@acme/config";
import { expect, test } from "vitest";
import {
  buildFaqPageJsonLd,
  buildSoftwareApplicationJsonLd,
  buildWebPageJsonLd,
  buildWebSiteJsonLd,
  classifyRoute,
  normalizeCanonicalUrl,
  normalizePathname,
  resolvePageMetadata,
  resolveSitePageContext,
  serializeJsonLd,
} from "./seo.ts";

test("normalizes pathnames and canonical URLs while omitting canonical on staging", () => {
  expect(normalizePathname("/")).toBe("/");
  expect(normalizePathname("/pricing/")).toBe("/pricing");
  expect(normalizePathname("features?utm=test#top")).toBe("/features");
  expect(normalizeCanonicalUrl("https://lectern.example", "/pricing/", false)).toBe(
    "https://lectern.example/pricing",
  );
  expect(normalizeCanonicalUrl("https://lectern.example", "/", false)).toBe("https://lectern.example/");
  expect(normalizeCanonicalUrl("https://lectern.example", "/pricing", true)).toBeUndefined();
  expect(normalizeCanonicalUrl(undefined, "/pricing", false)).toBeUndefined();
  expect(normalizeCanonicalUrl("javascript:alert(1)", "/pricing", false)).toBeUndefined();
});

test("applies searchMetadata overrides and falls back siteName to fallbackTitle", () => {
  const resolved = resolvePageMetadata({
    pathname: "/pricing/",
    fallbackTitle: "Fallback",
    fallbackDescription: "Fallback desc",
    searchMetadata: [
      {
        page: "/pricing",
        title: "Plans and pricing",
        description: "Pay for how much you make.",
        socialImage: "/og/pricing.png",
      },
    ],
    appName: "Lectern",
    siteOrigin: "https://lectern.example",
    staging: false,
  });
  expect(resolved.title).toBe("Plans and pricing");
  expect(resolved.description).toBe("Pay for how much you make.");
  expect(resolved.canonicalUrl).toBe("https://lectern.example/pricing");
  expect(resolved.robots).toBe("index, follow");
  expect(resolved.openGraph.siteName).toBe("Lectern");
  expect(resolved.openGraph.image).toBe("https://lectern.example/og/pricing.png");
  expect(resolved.twitter.card).toBe("summary_large_image");
});

test("marks staging and unpublished pages noindex without canonical", () => {
  const staging = resolvePageMetadata({
    pathname: "/",
    fallbackTitle: "Home",
    fallbackDescription: "Desc",
    siteOrigin: "https://staging.lectern.example",
    staging: true,
  });
  expect(staging.canonicalUrl).toBeUndefined();
  expect(staging.robots).toBe("noindex, nofollow");
  expect(staging.openGraph.siteName).toBe("Home");

  const unpublished = resolvePageMetadata({
    pathname: "/legal/terms",
    fallbackTitle: "Terms",
    fallbackDescription: "Terms desc",
    siteOrigin: "https://lectern.example",
    published: false,
  });
  expect(unpublished.canonicalUrl).toBeUndefined();
  expect(unpublished.robots).toBe("noindex, nofollow");
});

test("escapes angle brackets and line separators in JSON-LD serialization", () => {
  const site = buildWebSiteJsonLd({
    name: "Lectern </script><script>alert(1)</script>",
    description: "Write one paragraph.\u2028Leave with the deck.",
    url: "https://lectern.example/",
  });
  const serialized = serializeJsonLd(site);
  expect(serialized).not.toContain("</script>");
  expect(serialized).toContain("\\u003c/script>");
  expect(serialized).toContain("\\u2028");
  const parsed: unknown = JSON.parse(serialized);
  expect(parsed).toEqual(site);

  const app = buildSoftwareApplicationJsonLd({
    name: "Lectern",
    description: "Decks from a paragraph.",
    url: "https://lectern.example/",
    offers: [{ name: "Plus", price: "30", priceCurrency: "USD" }],
  });
  expect(app["@type"]).toBe("SoftwareApplication");
  expect(buildFaqPageJsonLd([{ question: "How?", answer: "Write a brief." }])["@type"]).toBe("FAQPage");
});

test("classifies public indexable and excluded routes accurately", () => {
  expect(classifyRoute("/")).toBe("indexable");
  expect(classifyRoute("/features/")).toBe("indexable");
  expect(classifyRoute("/pricing")).toBe("indexable");
  expect(classifyRoute("/help")).toBe("indexable");
  expect(classifyRoute("/legal/privacy")).toBe("indexable");

  expect(classifyRoute("/app")).toBe("excluded");
  expect(classifyRoute("/app/settings/profile")).toBe("excluded");
  expect(classifyRoute("/admin/config")).toBe("excluded");
  expect(classifyRoute("/sign-in")).toBe("excluded");
  expect(classifyRoute("/sign-up")).toBe("excluded");
  expect(classifyRoute("/internal/config/history")).toBe("excluded");
  expect(classifyRoute("/readyz")).toBe("excluded");
  expect(classifyRoute("/s/abc123")).toBe("excluded");
  expect(classifyRoute("/pricing", { staging: true })).toBe("excluded");
  expect(classifyRoute("/legal/terms", { published: false })).toBe("excluded");
});

test("buildWebPageJsonLd and resolveSitePageContext produce page metadata and structured data", () => {
  const webPage = buildWebPageJsonLd({
    name: "Pricing — Lectern",
    description: "Compare plans.",
    url: "https://lectern.example/pricing",
  });
  expect(webPage).toEqual({
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: "Pricing — Lectern",
    description: "Compare plans.",
    url: "https://lectern.example/pricing",
  });

  const ctx = resolveSitePageContext({
    settings: defaultProductSettings,
    pathname: "/pricing",
    fallbackTitle: "Pricing — Lectern",
    fallbackDescription: "Compare plans.",
    appName: "Lectern",
    siteOrigin: "https://lectern.example",
    staging: false,
  });
  expect(ctx.explicitSearchMetadata).toBeUndefined();
  expect(ctx.meta.title).toBe("Pricing — Lectern");
  expect(ctx.meta.canonicalUrl).toBe("https://lectern.example/pricing");
  expect(ctx.jsonLd).toEqual(webPage);
  expect(ctx.visibleMarketing.sections.every((section) => section.visible)).toBe(true);
});
