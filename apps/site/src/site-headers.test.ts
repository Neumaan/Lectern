import { expect, test } from "vitest";
import { withSiteHeaders } from "./site-headers.ts";

test("adds staging noindex to public assets and guest errors", () => {
  const asset = new URL("https://staging.example.test/_astro/site.Bp1NSGeW.css");
  const publicResponse = withSiteHeaders(new Response(), asset, true, true);
  expect(publicResponse.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
  const guestResponse = withSiteHeaders(new Response(null, { status: 404 }), asset, false, true);
  expect(guestResponse.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
  expect(guestResponse.headers.get("Cache-Control")).toBe("no-store");
});

test("revalidates unversioned assets even under the Astro asset path", () => {
  const asset = new URL("https://www.example.test/_astro/guide-overview.css");
  const response = withSiteHeaders(new Response(), asset, true, false);
  expect(response.headers.get("Cache-Control")).toBe("public, no-cache");
  expect(response.headers.get("X-Robots-Tag")).toBeNull();
});
