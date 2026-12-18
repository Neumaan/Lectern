import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build, preview } from "astro";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

const host = "127.0.0.1";
const workspaceUrl = "http://127.0.0.1:5555/app";
/** @type {string | undefined} */
let fixture;
/** @type {Awaited<ReturnType<typeof preview>> | undefined} */
let server;

beforeAll(async () => {
  fixture = await mkdtemp(join(tmpdir(), "slides-site-"));
  const config = {
    root: join(import.meta.dirname, ".."),
    outDir: join(fixture, "dist"),
    cacheDir: join(fixture, "astro-cache"),
    vite: { cacheDir: join(fixture, "vite-cache") },
    server: { host, port: 0 },
  };
  vi.stubEnv("PUBLIC_WORKSPACE_URL", workspaceUrl);
  try {
    await build(config);
  } finally {
    vi.unstubAllEnvs();
  }
  server = await preview(config);
}, 60_000);

afterAll(async () => {
  if (server) {
    await Promise.all([server.closed(), server.stop()]);
  }
  if (fixture) {
    await rm(fixture, { recursive: true, force: true });
  }
});

/** @param {string} path */
function request(path) {
  if (!server) throw new Error("Astro preview did not start.");
  return fetch(`http://${host}:${server.port}${path}`, {
    signal: AbortSignal.timeout(5_000),
  });
}

test("home serves usable HTML with links to help and the workspace", async () => {
  const response = await request("/");
  expect(response.status).toBe(200);
  const html = await response.text();
  expect(html).toMatch(/<title>Slides home \| Slides<\/title>/u);
  expect(html).toMatch(/<h1[^>]*>Slides home<\/h1>/u);
  expect(html).toContain('href="/help"');
  expect(html).toContain(`href="${workspaceUrl}"`);
});

test("help serves documentation with links to home and the workspace", async () => {
  const response = await request("/help");
  expect(response.status).toBe(200);
  const html = await response.text();
  expect(html).toContain("<title>Slides Help | Slides</title>");
  expect(html).toMatch(/<h1[^>]*>Slides Help<\/h1>/u);
  expect(html).toContain("Open the workspace");
  expect(html).toContain("Find your way back");
  expect(html).toContain('href="/"');
  expect(html).toContain(`href="${workspaceUrl}"`);
});

test("unknown pages explain the error and offer a way home", async () => {
  const response = await request("/missing-page");
  expect(response.status).toBe(404);
  const html = await response.text();
  expect(html).toContain("Page not found. Check the URL or return to the Slides homepage.");
  expect(html).toContain('href="/"');
});

test("missing assets return an HTTP error", async () => {
  const response = await request("/_astro/missing.js");
  expect(response.status).toBe(404);
  await response.body?.cancel();
});

test("the favicon is available in the static output", async () => {
  const response = await request("/favicon.png");
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("image/png");
  await response.body?.cancel();
});
