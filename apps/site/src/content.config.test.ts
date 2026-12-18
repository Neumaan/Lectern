import { expect, test, vi } from "vitest";

vi.mock("astro:content", () => ({
  defineCollection: <T>(definition: T) => definition,
}));

test("registers the Starlight docs and i18n collections with real loaders and schemas", async () => {
  const { collections } = await import("./content.config.ts");
  expect(Object.keys(collections)).toEqual(["docs", "i18n"]);
  if (!("loader" in collections.docs) || !("loader" in collections.i18n)) {
    throw new Error("Expected content layer collections with loaders.");
  }
  expect(collections.docs.loader.name).toBe("starlight-docs-loader");
  expect(collections.i18n.loader.name).toBe("starlight-i18n-loader");
  expect(collections.docs.loader).not.toBe(collections.i18n.loader);
  expect(collections.docs.schema).not.toBe(collections.i18n.schema);
});
