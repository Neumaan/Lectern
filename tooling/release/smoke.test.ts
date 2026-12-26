import type { ServerResponse } from "node:http";
import { afterEach, expect, test } from "vitest";
import { createApi } from "../../apps/api/src/index.ts";
import { withSiteHeaders } from "../../apps/site/src/site-headers.ts";
import { guardWorkspace } from "../../apps/web/workspace-access.ts";
import { createLocalHttpServerHarness } from "../../tests/fakes/local-http-server.ts";
import { createMigratedPgliteDatabase } from "../../tests/fakes/runtime-config-harness.ts";
import {
  createHttpTransport,
  observeReleaseIdentities,
  releaseSurfaces,
  runReleaseSmoke,
  type SmokePlan,
} from "./smoke.ts";

const candidate = "5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e";
const previous = "455a05d0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6";
const asset = "/_astro/site.Bp1NSGeW.css";
const guestPath = "/unavailable-artifact/unavailable-content";
const hosted = {
  api: "https://api-staging.release.test",
  site: "https://staging.release.test",
  share: "https://share-staging.release.test",
  workspace: "https://app-staging.release.test",
};
const cleanup: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  await Promise.all(cleanup.splice(0).map((close) => close()));
});

async function listen(handler: Parameters<ReturnType<typeof createLocalHttpServerHarness>["start"]>[0]) {
  const server = createLocalHttpServerHarness();
  cleanup.push(() => server.close());
  return server.start(handler);
}

async function send(res: ServerResponse, response: Response) {
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}

function siteHost(kind: "public" | "share", release: string, { crossServe = false } = {}) {
  return listen((req, res) => {
    const url = new URL(req.url ?? "/", "https://site.release.test");
    const publicSite = kind === "public" || crossServe;
    let response = new Response("Not found", { status: 404 });
    if (publicSite && url.pathname === "/") response = new Response(`<link href="${asset}" rel="stylesheet">`);
    else if (publicSite && url.pathname === asset) response = new Response("body{}");
    else if (kind === "share" && url.pathname === guestPath)
      response = new Response("Unavailable", { status: 404 });
    void send(res, withSiteHeaders(response, url, { publicSite, staging: true, release }));
  });
}

type StackOptions = { workspace?: string; adminRoutesPresent?: boolean; crossServe?: boolean };

async function startStack(options: StackOptions = {}) {
  const api = createApi(undefined, {
    release: candidate,
    ...(options.adminRoutesPresent === true && {
      database: await createMigratedPgliteDatabase(),
      operatorHarness: { enabled: true, resolveActor: () => undefined },
    }),
  });
  cleanup.push(() => api.close());
  const guard = guardWorkspace("http://127.0.0.1:9", false, options.workspace ?? candidate);
  const local = {
    api: await api.listen({ host: "127.0.0.1", port: 0 }),
    site: await siteHost("public", candidate),
    share: await siteHost("share", candidate, { crossServe: options.crossServe ?? false }),
    workspace: await listen((req, res) => guard(req, res, () => res.end("<!doctype html>"))),
  };
  const byHost = new Map(
    releaseSurfaces.map((surface) => [new URL(hosted[surface]).host, local[surface]] as const),
  );
  return createHttpTransport({
    deadlineMs: 5_000,
    resolve: (url) => {
      const target = byHost.get(url.host);
      return target === undefined ? url : new URL(url.pathname + url.search, target);
    },
  });
}

const plan = (origins: SmokePlan["origins"] = hosted): SmokePlan => ({
  candidate,
  origins,
  guestPath,
  adminRoutes: [{ method: "GET", path: "/internal/config/history" }],
});

const noFindings = {
  "release-identity": [],
  smoke: [],
  https: [],
  cache: [],
  indexing: [],
  "route-isolation": [],
  "admin-routes": [],
};

test("qualifies a release whose surfaces all serve the candidate with the expected policies", async () => {
  const report = await runReleaseSmoke(plan(), await startStack());
  expect(report.findings).toEqual(noFindings);
  expect(report.qualified).toBe(true);
  expect(report.identities).toEqual({ api: candidate, site: candidate, share: candidate, workspace: candidate });
});

test("refuses a mixed deployment even when every other smoke check passes", async () => {
  const transport = await startStack({ workspace: previous });
  const report = await runReleaseSmoke(plan(), transport);
  expect(report.qualified).toBe(false);
  expect(report.findings).toEqual({
    ...noFindings,
    "release-identity": [`workspace serves ${previous}, expected ${candidate}.`],
  });
  expect(await observeReleaseIdentities(hosted, guestPath, transport)).toEqual({
    api: candidate,
    site: candidate,
    share: candidate,
    workspace: previous,
  });
});

test("reports exposed admin routes and broken host isolation without naming hosts", async () => {
  const report = await runReleaseSmoke(plan(), await startStack({ adminRoutesPresent: true, crossServe: true }));
  expect(report.qualified).toBe(false);
  expect(report.findings["admin-routes"]).toEqual([
    "api GET /internal/config/history answered 403, expected 404.",
  ]);
  expect(report.findings["route-isolation"]).toEqual([
    `share GET ${asset} answered 200, expected 404.`,
    "share GET / answered 200, expected 404.",
  ]);
  expect(report.findings.cache).toEqual([
    `share GET ${asset} sent cache-control public, max-age=31536000, immutable, expected no-store.`,
    "share GET / sent cache-control public, no-cache, expected no-store.",
  ]);
  expect(JSON.stringify(report)).not.toContain("release.test");
}, 30_000);

test("refuses plain HTTP origins and unreachable surfaces", async () => {
  const transport = await startStack();
  const insecure = { ...hosted, workspace: "http://127.0.0.1:9" };
  const report = await runReleaseSmoke(plan(insecure), transport);
  expect(report.qualified).toBe(false);
  expect(report.findings.https).toEqual(["workspace origin does not use HTTPS."]);
  expect(report.findings.smoke).toEqual([
    "workspace GET /sign-in was unreachable.",
    "workspace GET /app was unreachable.",
    "workspace GET /app/unknown-destination was unreachable.",
  ]);
  expect(report.findings["release-identity"]).toEqual([
    `workspace serves no release identity, expected ${candidate}.`,
  ]);
  expect(report.identities.workspace).toBeNull();
});
