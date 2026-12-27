import { defaultPublicContent } from "@acme/config";
import { afterEach, expect, test, vi } from "vitest";

vi.mock("astro:content", () => import("../../../tests/fakes/astro-content.ts"));

/** @param loader The collection loader, which must be an inline loader. */
async function inlineEntries(loader: unknown): Promise<unknown> {
  if (typeof loader !== "function") throw new Error("Expected an inline loader.");
  const entries: unknown = await Promise.resolve(Reflect.apply(loader, undefined, []));
  return entries;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

test("registers the docs collection with the copy-aware loader and the i18n strings from the copy", async () => {
  vi.stubEnv("APP_PROFILE", "local");
  const { collections } = await import("./content.config.ts");
  expect(Object.keys(collections)).toEqual(["docs", "i18n"]);
  const { docs, i18n } = collections;
  if (!("loader" in docs) || typeof docs.loader !== "object" || !("loader" in i18n)) {
    throw new Error("Expected content layer collections with loaders.");
  }
  expect(docs.loader.name).toBe("site-docs-loader");
  expect(await inlineEntries(i18n.loader)).toEqual([
    {
      id: "en-US",
      "404.text": defaultPublicContent.copy.notFoundSiteMessage,
      "skipLink.label": defaultPublicContent.navigation.skipToContentLabel,
      "page.nextLink": defaultPublicContent.uiLabels.next,
      "page.previousLink": defaultPublicContent.uiLabels.previous,
    },
  ]);
  expect(docs.schema).not.toBe(i18n.schema);
});

test("the i18n strings follow the build's settings", async () => {
  vi.stubEnv("APP_PROFILE", "local");
  vi.stubEnv(
    "PRODUCT_SETTINGS_JSON",
    JSON.stringify({
      appName: "Lectern",
      artifactTypes: [{ key: "slides", label: "Slides", available: true }],
      copy: { notFoundSiteMessage: "No page here." },
      localization: { locale: "ar", direction: "rtl" },
    }),
  );
  const { collections } = await import("./content.config.ts");
  const { i18n } = collections;
  if (!("loader" in i18n)) throw new Error("Expected a content layer collection.");
  expect(await inlineEntries(i18n.loader)).toMatchObject([{ id: "ar", "404.text": "No page here." }]);
});
