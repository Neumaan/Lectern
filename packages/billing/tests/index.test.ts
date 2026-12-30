import { expect, test } from "vitest";
import { checkCatalog } from "../index.ts";

test("a draft pack without a product ID needs no provider", async () => {
  const draft = { key: "new", label: "Draft", usdCents: 100, taxIncluded: false };
  const empty = { plans: [], packs: [] };
  expect(await checkCatalog(empty, { ...empty, packs: [draft] })).toBeUndefined();
});
