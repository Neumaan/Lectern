import { Server, request as httpRequest } from "node:http";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { build, preview } from "astro";
import { localStack } from "@acme/local-stack";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

const siteRoot = join(import.meta.dirname, "..");
const shareHost = `${localStack.guestHost}:${localStack.ports.site}`;
/** @type {string | undefined} */
let fixture;
/** @type {Awaited<ReturnType<typeof preview>> | undefined} */
let server;

beforeAll(async () => {
  // The Worker project resolves the Cloudflare adapter from the site package, so it builds inside dist/.
  await mkdir(join(siteRoot, "dist"), { recursive: true });
  fixture = await mkdtemp(join(siteRoot, "dist", "guest-test-"));
  const root = join(fixture, "worker-project");
  await mkdir(root, { recursive: true });
  await mkdir(join(fixture, "public"), { recursive: true });
  const cloudflareConfig = relative(root, join(siteRoot, "cloudflare.config.ts")).replaceAll("\\", "/");
  await writeFile(join(root, "cloudflare.config.ts"), `export { default } from "${cloudflareConfig}";\n`);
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
  if (fixture) await rm(fixture, { recursive: true, force: true });
});

/**
 * @param {string} host The host the Worker routes on.
 * @param {string} path
 * @returns {Promise<{ status: number; text: string }>}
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
        resolve({ status: response.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8") }),
      );
      response.once("error", reject);
    });
    req.once("timeout", () => req.destroy(new Error(`Timed out requesting ${path}.`)));
    req.once("error", reject);
    req.end();
  });
}

test("the guest unavailable page renders the build's heading and language, escaped", async () => {
  const response = await request(shareHost, "/some-artifact/some-content");
  expect(response.status).toBe(404);
  expect(response.text).toMatch(/<html lang="ar" dir="rtl">/u);
  expect(response.text).toContain("<title>Shares &amp; links are gone</title>");
  expect(response.text).toMatch(/<h1>Shares &amp; links are gone<\/h1>/u);
});

test("requests the Worker does not route answer with the build's not-found copy", async () => {
  for (const path of ["/help", "/_astro/guest.js"]) {
    const response = await request(shareHost, path);
    expect(response.status).toBe(404);
    expect(response.text).toBe("Nothing lives here.");
  }
});
