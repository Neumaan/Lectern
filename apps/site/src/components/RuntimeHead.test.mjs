import { get } from "node:http";
import { mkdir, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { build, preview } from "astro";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

const host = "127.0.0.1";
const workspaceUrl = "http://127.0.0.1:5555/app";
const siteRoot = join(import.meta.dirname, "../..");
const siteDist = join(siteRoot, "dist");
const settings = {
  appName: "Canvas & Co",
  artifactTypes: [{ key: "deck", label: "Deck", available: true }],
  copy: {
    homeTitle: "Studio Home",
    homeDescription: "Start in the studio.",
    homeLead: "Pick up where your team left off.",
    helpTitle: "Support",
    helpDescription: "Get unstuck in the studio.",
    helpOpenHeading: "Go to the studio",
    notFoundSiteMessage: "Nothing lives at this address.",
    titleTemplate: "{appName}: {heading}",
  },
  branding: { faviconUrl: "/brand/studio-icon.svg" },
  localization: { locale: "ar", direction: "rtl" },
  navigation: { skipToContentLabel: "Jump to the page" },
  uiLabels: { next: "Onward", previous: "Back a page" },
};
/** @type {string | undefined} */
let fixture;
/** @type {Awaited<ReturnType<typeof preview>> | undefined} */
let server;

beforeAll(async () => {
  await mkdir(siteDist, { recursive: true });
  fixture = await mkdtemp(join(siteDist, "runtime-head-test-"));
  const config = {
    root: siteRoot,
    outDir: join(fixture, "dist"),
    cacheDir: join(fixture, "astro-cache"),
    vite: { cacheDir: join(fixture, "vite-cache") },
    server: { host, port: 0 },
  };
  vi.stubEnv("APP_PROFILE", "local");
  vi.stubEnv("HTTP_DEADLINE_MS", "4321");
  vi.stubEnv("SESSION_CHECK_DEADLINE_MS", "1234");
  vi.stubEnv("PUBLIC_WORKSPACE_URL", workspaceUrl);
  vi.stubEnv("PRODUCT_SETTINGS_JSON", JSON.stringify(settings));
  try {
    await build(config);
    server = await preview(config);
  } finally {
    vi.unstubAllEnvs();
  }
}, 60_000);

afterAll(async () => {
  if (server) {
    await Promise.all([server.closed(), server.stop()]);
  }
  if (fixture) {
    await rm(fixture, { recursive: true, force: true });
  }
});

/**
 * @param {string} path
 * @returns {Promise<{ status: number; contentType: string; text: string }>}
 */
function request(path) {
  if (!server) throw new Error("Astro preview did not start.");
  const url = `http://${host}:${server.port}${path}`;
  return new Promise((resolve, reject) => {
    const req = get(url, { signal: AbortSignal.timeout(5_000) }, (response) => {
      /** @type {Buffer[]} */
      const chunks = [];
      response.on("data", (/** @type {Buffer | string} */ chunk) => chunks.push(Buffer.from(chunk)));
      response.once("end", () => {
        resolve({
          status: response.statusCode ?? 0,
          contentType: response.headers["content-type"] ?? "",
          text: Buffer.concat(chunks).toString("utf8"),
        });
      });
      response.once("error", reject);
    });
    req.once("error", reject);
  });
}

test("home serves usable HTML with links to help and the workspace", async () => {
  const response = await request("/");
  expect(response.status).toBe(200);
  expect(response.text).toContain("<title>Canvas & Co: Studio Home</title>");
  expect(response.text).toMatch(/<h1[^>]*>Studio Home<\/h1>/u);
  expect(response.text).toContain('<meta name="description" content="Start in the studio."/>');
  expect(response.text).toContain('<meta property="og:title" content="Studio Home"/>');
  expect(response.text).toContain("Pick up where your team left off.");
  expect(response.text).toContain('aria-label="Site navigation"');
  expect(response.text).toContain('href="/help"');
  expect(response.text).toContain('href="http://127.0.0.1:5555/sign-in"');
  expect(response.text).toContain('href="http://127.0.0.1:5555/sign-up"');
  expect(response.text).toContain("Get started");
  expect(response.text).toContain('data-session-deadline="1234"');
  expect(response.text).toContain(`href="${workspaceUrl}"`);
});

test("help serves documentation with links to home and the workspace", async () => {
  const response = await request("/help");
  expect(response.status).toBe(200);
  expect(response.text).toContain("<title>Canvas & Co: Support</title>");
  expect(response.text).toMatch(/<h1[^>]*>Support<\/h1>/u);
  expect(response.text).toContain('<meta name="description" content="Get unstuck in the studio."/>');
  expect(response.text).toContain("Go to the studio");
  expect(response.text).toContain("Find your way back");
  expect(response.text).toContain('href="/"');
  expect(response.text).toContain(`href="${workspaceUrl}"`);
});

test("unknown pages explain the error and offer a way home", async () => {
  const response = await request("/missing-page");
  expect(response.status).toBe(404);
  expect(response.text).toContain("<title>Canvas & Co: 404</title>");
  expect(response.text).toContain("Nothing lives at this address.");
  expect(response.text).toContain('href="/"');
});

test("missing assets return an HTTP error", async () => {
  const response = await request("/_astro/missing.js");
  expect(response.status).toBe(404);
});

test("pages declare the language and direction of the build's localization", async () => {
  for (const path of ["/", "/help", "/missing-page"]) {
    const response = await request(path);
    expect(response.text).toMatch(/^<!DOCTYPE html><html lang="ar" dir="rtl"/u);
  }
});

test("Starlight's skip and pagination links use the copy, not Starlight's translation of the locale", async () => {
  const home = await request("/");
  expect(home.text).toMatch(/<a class="sl-skip-link"[^>]*>Jump to the page<\/a>/u);
  expect(home.text).toContain("Onward");
  const help = await request("/help");
  // RuntimeHead's applyStarlightLabels finds the labels by this markup, as the label's leading text.
  expect(home.text).toMatch(
    /<div class="pagination-links[^"]*"[^>]*>.*?rel="next"[^>]*>.*?<span[^>]*>\s*Onward\s*<br/su,
  );
  expect(help.text).toMatch(
    /<div class="pagination-links[^"]*"[^>]*>.*?rel="prev"[^>]*>.*?<span[^>]*>\s*Back a page\s*<br/su,
  );
});

test("pages carry the markup applyDocumentTitle reads the heading and product name from", async () => {
  const help = await request("/help");
  expect(help.text).toMatch(/class="site-title[^"]*"[^>]*>.*?<span[^>]*>\s*Canvas &amp; Co\s*<\/span>/su);
  expect(help.text).toMatch(/<main[^>]*>.*?<h1[^>]*>Support<\/h1>/su);
});

test("pages link the favicon of the build's branding", async () => {
  for (const path of ["/", "/help", "/missing-page"]) {
    const response = await request(path);
    expect(response.text).toContain(
      '<link rel="shortcut icon" href="/brand/studio-icon.svg" type="image/svg+xml"/>',
    );
  }
});

test("the default favicon asset is available in the static output", async () => {
  const response = await request("/favicon.png");
  expect(response.status).toBe(200);
  expect(response.contentType).toBe("image/png");
});

// tsc does not read .astro scripts, so only the build shows that every settings read carries a deadline.
test("the runtime settings script reads within the build's HTTP deadline", async () => {
  if (!fixture) throw new Error("Astro build did not run.");
  const dist = join(fixture, "dist");
  const scripts = (await readdir(dist, { recursive: true })).filter((file) => file.endsWith(".js"));
  const sources = await Promise.all(scripts.map((file) => readFile(join(dist, file), "utf8")));
  const runtimeHead = sources.filter((_, index) => scripts[index]?.includes("RuntimeHead.astro"));
  expect(runtimeHead).toHaveLength(1);
  // The page already shows the built defaults, so each read gets one attempt within the build's deadline.
  expect(runtimeHead[0]).toMatch(/\{deadlineMs:4321,maxAttempts:1\}/u);
  expect(sources.some((source) => source.includes("__RUNTIME_CONFIG_DEADLINE_MS__"))).toBe(false);
  expect(runtimeHead[0]).toContain("{appName}: {heading}");
  expect(sources.some((source) => source.includes("__BUILT_TITLE_TEMPLATE__"))).toBe(false);
  const runtimeClient =
    sources.find((_, index) => scripts[index]?.includes("runtime-config-client")) ?? runtimeHead[0];
  // The published favicon replaces the built one after load.
  expect(runtimeClient).toContain(`link[rel~="icon"]`);
  // Each failed read goes to the browser's error reporting rather than falling back silently (D-037).
  expect(runtimeClient).toContain("reportError(");
});
