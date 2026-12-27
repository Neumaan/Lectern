import { expect, test } from "vitest";
import { cacheControl } from "../../index.ts";

test("names the staging host cache policies once, as the spec's host table states them", () => {
  expect(cacheControl).toEqual({
    noStore: "no-store",
    revalidate: "public, no-cache",
    immutable: "public, max-age=31536000, immutable",
  });
});
