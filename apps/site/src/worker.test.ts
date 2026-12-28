import { defaultLimits, defaultPublicContent, limitsFor, publicContentPath } from "@acme/config";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createFetchHarness } from "../../../tests/fakes/fetch-harness.ts";
import { createAssetsBinding } from "../../../tests/fakes/workers-assets.ts";
import siteWorker from "./worker.ts";

const release = "5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e";
const builtNotFound = "Built: nothing lives at this address.";
const fetchHarness = createFetchHarness();
let reported: string[] = [];

beforeEach(() => {
  reported = [];
  vi.stubGlobal("__SITE_NOT_FOUND_MESSAGE__", builtNotFound);
  vi.stubGlobal("__GUEST_UNAVAILABLE_PAGE__", { lang: "en-US", dir: "ltr", heading: "This link is unavailable" });
  vi.stubGlobal("__SITE_HTTP_BUDGET__", limitsFor("http", defaultLimits));
  vi.stubGlobal("reportError", (error: unknown) => reported.push(error instanceof Error ? error.message : "?"));
});

afterEach(() => {
  vi.unstubAllGlobals();
  fetchHarness.reset();
  fetchHarness.restore();
});

function startSite(staging = "true") {
  const assets = createAssetsBinding({ "/index.html": "public home", "/_astro/site.AbCd1234.css": "styles" });
  const env = {
    ASSETS: assets,
    PUBLIC_HOST: "www.example.test",
    SHARE_HOST: "share.example.test",
    API_ORIGIN: "https://api.example.test",
    STAGING: staging,
    RELEASE: release,
  };
  const visit = (url: string) => siteWorker.fetch(new Request(url), env);
  return { assets, visit };
}

/** The API publishes a not-found message and records each read the Worker makes. */
function publishedApi() {
  const reads: string[] = [];
  fetchHarness.respondWith((input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    reads.push(url.href);
    const copy = { ...defaultPublicContent.copy, notFoundSiteMessage: "Published: that page is gone." };
    return Response.json({ ...defaultPublicContent, copy });
  });
  fetchHarness.install();
  return reads;
}

test("serves the public host from the static assets with the public cache policy", async () => {
  const reads = publishedApi();
  const { assets, visit } = startSite("false");
  const home = await visit("https://www.example.test/index.html");
  expect([home.status, await home.text()]).toEqual([200, "public home"]);
  expect(home.headers.get("cache-control")).toBe("public, no-cache");
  expect(home.headers.get("x-release-identity")).toBe(release);
  expect(home.headers.get("x-content-type-options")).toBe("nosniff");
  expect(home.headers.get("x-robots-tag")).toBeNull();
  const styles = await visit("https://www.example.test/_astro/site.AbCd1234.css");
  expect(styles.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
  expect(assets.requested).toEqual(["/index.html", "/_astro/site.AbCd1234.css"]);
  expect(reads).toEqual([]);
});

test("answers a share-host path that is no guest link with the published not-found message", async () => {
  const reads = publishedApi();
  const { assets, visit } = startSite();
  for (const path of ["/", "/only-one-segment", "/a/b/c", "/_astro/chunk.js"]) {
    const missing = await visit(`https://share.example.test${path}`);
    expect([missing.status, await missing.text()], path).toEqual([404, "Published: that page is gone."]);
    expect(missing.headers.get("cache-control"), path).toBe("no-store");
    expect(missing.headers.get("x-robots-tag"), path).toBe("noindex, nofollow");
  }
  expect(reads).toHaveLength(4);
  expect(new Set(reads)).toEqual(new Set([`https://api.example.test${publicContentPath}`]));
  expect(assets.requested).toEqual([]);
  expect(reported).toEqual([]);
});

test("answers any other host with the built not-found message when the published copy is unavailable", async () => {
  fetchHarness.respondWith(() => new Response("down", { status: 503 }));
  fetchHarness.install();
  const { assets, visit } = startSite();
  const missing = await visit("https://elsewhere.example.test/deck/one");
  expect([missing.status, await missing.text()]).toEqual([404, builtNotFound]);
  expect(missing.headers.get("cache-control")).toBe("no-store");
  expect(assets.requested).toEqual([]);
  expect(reported).toHaveLength(1);
  expect(reported[0]).toContain(`The guest response uses the build's ${publicContentPath}`);
});
