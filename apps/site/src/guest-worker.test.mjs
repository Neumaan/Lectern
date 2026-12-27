import { Server, request as httpRequest } from "node:http";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { build, preview } from "astro";
import {
  defaultProductSettings,
  defaultPublicContent,
  projectPublicLocalization,
  publicLocalizationPath,
} from "@acme/config";
import { localStack } from "@acme/local-stack";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { createLocalHttpServerHarness } from "../../../tests/fakes/local-http-server.ts";

const siteRoot = join(import.meta.dirname, "..");
const shareHost = `${localStack.guestHost}:${localStack.ports.site}`;
/** @type {string | undefined} */
let fixture;
/** @type {Awaited<ReturnType<typeof preview>> | undefined} */
let server;
const api = createLocalHttpServerHarness();
/**
 * What the fake API publishes. Without a value it answers 503, so the Worker keeps the build's values.
 * @type {{ content: unknown; localization: unknown } | undefined}
 */
let published;

/** Starts the fake API the built Worker reads the published copy from. */
function startApi() {
  return api.start((req, res) => {
    if (published === undefined) {
      res.writeHead(503).end();
    } else {
      const body = req.url === publicLocalizationPath ? published.localization : published.content;
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
    }
  });
}

beforeAll(async () => {
  // The Worker project resolves the Cloudflare adapter from the site package, so it builds inside dist/.
  await mkdir(join(siteRoot, "dist"), { recursive: true });
  fixture = await mkdtemp(join(siteRoot, "dist", "guest-test-"));
  const root = join(fixture, "worker-project");
  await mkdir(root, { recursive: true });
  await mkdir(join(fixture, "public"), { recursive: true });
  const cloudflareConfig = relative(root, join(siteRoot, "cloudflare.config.ts")).replaceAll("\\", "/");
  await writeFile(join(root, "cloudflare.config.ts"), `export { default } from "${cloudflareConfig}";\n`);
  const apiOrigin = await startApi();
  const config = {
    // Astro joins the config file to the root.
    configFile: relative(root, join(siteRoot, "astro.worker.config.mjs")),
    root,
    publicDir: join(fixture, "public"),
    outDir: join(fixture, "dist"),
    cacheDir: join(fixture, "astro-cache"),
    vite: { cacheDir: join(fixture, "vite-cache") },
    server: { host: localStack.host, port: 0 },
    logLevel: /** @type {const} */ ("silent"),
  };
  vi.stubEnv("APP_PROFILE", "local");
  vi.stubEnv("PUBLIC_API_ORIGIN", apiOrigin);
  vi.stubEnv(
    "PRODUCT_SETTINGS_JSON",
    JSON.stringify({
      appName: "Lectern",
      artifactTypes: [{ key: "slides", label: "Slides", available: true }],
      copy: { guestUnavailableHeading: "Shares & links are gone", notFoundSiteMessage: "Nothing lives here." },
      localization: { locale: "ar", direction: "rtl" },
    }),
  );
  try {
    await build(config);
    server = await preview(config);
  } finally {
    vi.unstubAllEnvs();
  }
}, 120_000);

afterAll(async () => {
  if (server) await server.stop();
  await api.close();
  if (fixture) await rm(fixture, { recursive: true, force: true });
});

afterEach(() => {
  published = undefined;
});

/**
 * @param {string} host The host the Worker routes on.
 * @param {string} path
 * @returns {Promise<{ status: number; headers: import("node:http").IncomingHttpHeaders; text: string }>}
 */
function request(host, path) {
  // The adapter preview reports the requested port 0, so read the port its HTTP server listens on.
  const listener = server && "server" in server ? server.server : undefined;
  const address = listener instanceof Server ? listener.address() : null;
  if (!address || typeof address === "string") throw new Error("The guest Worker preview did not start.");
  const options = { host: localStack.host, port: address.port, path, headers: { host }, timeout: 10_000 };
  return new Promise((resolve, reject) => {
    const req = httpRequest(options, (response) => {
      /** @type {Buffer[]} */
      const chunks = [];
      response.on("data", (/** @type {Buffer | string} */ chunk) => chunks.push(Buffer.from(chunk)));
      response.once("end", () =>
        resolve({
          status: response.statusCode ?? 0,
          headers: response.headers,
          text: Buffer.concat(chunks).toString("utf8"),
        }),
      );
      response.once("error", reject);
    });
    req.once("timeout", () => req.destroy(new Error(`Timed out requesting ${path}.`)));
    req.once("error", reject);
    req.end();
  });
}

test("the guest unavailable page renders the build's heading and language when the API fails", async () => {
  const response = await request(shareHost, "/some-artifact/some-content");
  expect(response.status).toBe(404);
  expect(response.headers["cache-control"]).toBe("no-store");
  expect(response.text).toMatch(/<html lang="ar" dir="rtl">/u);
  expect(response.text).toContain("<title>Shares &amp; links are gone</title>");
  expect(response.text).toMatch(/<h1>Shares &amp; links are gone<\/h1>/u);
});

test("requests the Worker does not route answer with the build's not-found copy when the API fails", async () => {
  for (const path of ["/help", "/_astro/guest.js"]) {
    const response = await request(shareHost, path);
    expect(response.status).toBe(404);
    expect(response.headers["cache-control"], path).toBe("no-store");
    expect(response.text).toBe("Nothing lives here.");
  }
});

test("the guest responses render the published copy and localization at request time, escaped", async () => {
  published = {
    content: {
      ...defaultPublicContent,
      copy: {
        ...defaultPublicContent.copy,
        guestUnavailableHeading: "Decks & shares rest here",
        notFoundSiteMessage: "No page at this address.",
      },
    },
    localization: projectPublicLocalization({
      ...defaultProductSettings,
      localization: { ...defaultProductSettings.localization, locale: "he", direction: "rtl" },
    }),
  };
  const guest = await request(shareHost, "/some-artifact/some-content");
  expect(guest.status).toBe(404);
  expect(guest.headers["cache-control"]).toBe("no-store");
  expect(guest.text).toMatch(/<html lang="he" dir="rtl">/u);
  expect(guest.text).toContain("<title>Decks &amp; shares rest here</title>");
  expect(guest.text).not.toContain("some-artifact");
  const unrouted = await request(shareHost, "/help");
  expect(unrouted).toMatchObject({ status: 404, text: "No page at this address." });
  expect(unrouted.headers["cache-control"]).toBe("no-store");
});
