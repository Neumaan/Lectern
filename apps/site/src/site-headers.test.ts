import { expect, test } from "vitest";
import { withSiteHeaders } from "./site-headers.ts";

test("adds staging noindex to public assets and guest errors", () => {
  const asset = new URL("https://staging.example.test/_astro/site.Bp1NSGeW.css");
  const publicResponse = withSiteHeaders(new Response(), asset, { publicSite: true, staging: true });
  expect(publicResponse.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
  const guestResponse = withSiteHeaders(new Response(null, { status: 404 }), asset, {
    publicSite: false,
    staging: true,
  });
  expect(guestResponse.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
  expect(guestResponse.headers.get("Cache-Control")).toBe("no-store");
});

test("revalidates unversioned assets even under the Astro asset path", () => {
  const asset = new URL("https://www.example.test/_astro/guide-overview.css");
  const response = withSiteHeaders(new Response(), asset, { publicSite: true, staging: false });
  expect(response.headers.get("Cache-Control")).toBe("public, no-cache");
  expect(response.headers.get("X-Robots-Tag")).toBeNull();
});

test("names the release identity on public, guest and error responses", () => {
  const release = "5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e";
  const home = new URL("https://staging.example.test/");
  expect(
    withSiteHeaders(new Response(), home, { publicSite: true, staging: true, release }).headers.get(
      "x-release-identity",
    ),
  ).toBe(release);
  const missing = withSiteHeaders(new Response(null, { status: 404 }), home, {
    publicSite: false,
    staging: true,
    release,
  });
  expect(missing.headers.get("x-release-identity")).toBe(release);
  expect(
    withSiteHeaders(new Response(), home, { publicSite: true, staging: false }).headers.has("x-release-identity"),
  ).toBe(false);
});

test("tells browsers not to sniff content types on public, guest and error responses", () => {
  const home = new URL("https://www.example.test/");
  const responses = [
    withSiteHeaders(new Response(), home, { publicSite: true, staging: false }),
    withSiteHeaders(new Response(null, { status: 404 }), home, { publicSite: false, staging: true }),
    withSiteHeaders(new Response("Not here", { status: 404 }), home, { publicSite: true, staging: false }),
  ];
  expect(responses.map((response) => response.headers.get("X-Content-Type-Options"))).toEqual([
    "nosniff",
    "nosniff",
    "nosniff",
  ]);
});
