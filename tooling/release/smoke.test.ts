import type { ServerResponse } from "node:http";
import { defaultLimits, limitsFor } from "@acme/config";
import { afterEach, expect, test } from "vitest";
import { createApi } from "../../apps/api/src/index.ts";
import { withSiteHeaders } from "../../apps/site/src/site-headers.ts";
import { guardWorkspace } from "../../apps/web/workspace-access.ts";
import { createLocalHttpServerHarness } from "../../tests/fakes/local-http-server.ts";
import {
  createHttpTransport,
  describeSmokeFinding,
  observeReleaseIdentities,
  parseSmokeReport,
  releaseSurfaces,
  runReleaseSmoke,
  type SmokeFinding,
  type SmokePlan,
  type SmokeReport,
  type SmokeTransport,
} from "./smoke.ts";

const candidate = "5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e";
const previous = "455a05d0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6";
const asset = "/_astro/site.Bp1NSGeW.css";
const guestPath = "/unavailable-artifact/unavailable-content";
const hosted = {
  api: "https://api-staging.release.test",
  site: "https://staging.release.test",
  guest: "https://guest-staging.release.test",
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

function siteHost(kind: "public" | "guest", release: string, { crossServe = false } = {}) {
  return listen((req, res) => {
    const url = new URL(req.url ?? "/", "https://site.release.test");
    const publicSite = kind === "public" || crossServe;
    let response = new Response("Not found", { status: 404 });
    if (publicSite && url.pathname === "/") response = new Response(`<link href="${asset}" rel="stylesheet">`);
    else if (publicSite && url.pathname === asset) response = new Response("body{}");
    else if (kind === "guest" && url.pathname === guestPath)
      response = new Response("Unavailable", { status: 404 });
    void send(res, withSiteHeaders(response, url, { publicSite, staging: true, release }));
  });
}

type StackOptions = { workspace?: string; adminRoutesPresent?: boolean; crossServe?: boolean };

async function startStack(options: StackOptions = {}) {
  const api = createApi(undefined, { release: candidate });
  if (options.adminRoutesPresent === true) {
    api.get("/internal/config/history", async (_request, reply) => reply.code(403).send());
  }
  cleanup.push(() => api.close());
  const guard = guardWorkspace({
    apiOrigin: "http://127.0.0.1:9",
    development: false,
    limits: limitsFor("workspaceAccess", defaultLimits),
    // The smoke reads release headers only; it never reaches a page that falls back and warns.
    logger: { warn: () => undefined },
    release: options.workspace ?? candidate,
  });
  const local = {
    api: await api.listen({ host: "127.0.0.1", port: 0 }),
    site: await siteHost("public", candidate),
    guest: await siteHost("guest", candidate, { crossServe: options.crossServe ?? false }),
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

const only = (report: SmokeReport, category: SmokeFinding["category"]) =>
  report.findings.filter((finding) => finding.category === category);

test("qualifies a release whose surfaces all serve the candidate with the expected policies", async () => {
  const report = await runReleaseSmoke(plan(), await startStack());
  expect(report.findings).toEqual([]);
  expect(report.qualified).toBe(true);
  expect(report.identities).toEqual({ api: candidate, site: candidate, guest: candidate, workspace: candidate });
  expect(parseSmokeReport(JSON.parse(JSON.stringify(report)))).toEqual(report);
});

test("refuses a mixed deployment even when every other smoke check passes", async () => {
  const transport = await startStack({ workspace: previous });
  const report = await runReleaseSmoke(plan(), transport);
  expect(report.qualified).toBe(false);
  expect(report.findings).toEqual([
    { category: "identity", surface: "workspace", expected: candidate, observed: previous },
  ]);
  expect(await observeReleaseIdentities(hosted, guestPath, transport)).toEqual({
    api: candidate,
    site: candidate,
    guest: candidate,
    workspace: previous,
  });
});

test("reports exposed admin routes and broken host isolation without naming hosts", async () => {
  const report = await runReleaseSmoke(plan(), await startStack({ adminRoutesPresent: true, crossServe: true }));
  expect(report.qualified).toBe(false);
  const route = (surface: string, method: string, path: string) => ({ surface, method, path });
  expect(only(report, "admin-route")).toEqual([
    { category: "admin-route", ...route("api", "GET", "/internal/config/history"), expected: 404, observed: 403 },
  ]);
  expect(only(report, "isolation")).toEqual([
    { category: "isolation", ...route("guest", "GET", asset), expected: 404, observed: 200 },
    { category: "isolation", ...route("guest", "GET", "/"), expected: 404, observed: 200 },
  ]);
  expect(only(report, "cache")).toEqual([
    {
      category: "cache",
      ...route("guest", "GET", asset),
      expected: "no-store",
      observed: "public, max-age=31536000, immutable",
    },
    { category: "cache", ...route("guest", "GET", "/"), expected: "no-store", observed: "public, no-cache" },
  ]);
  expect(only(report, "status")).toEqual([]);
  expect(JSON.stringify(report)).not.toContain("release.test");
}, 30_000);

test("refuses plain HTTP origins and keeps unreachable surfaces apart from wrong statuses", async () => {
  const transport = await startStack();
  const insecure = { ...hosted, workspace: "http://127.0.0.1:9" };
  const report = await runReleaseSmoke(plan(insecure), transport);
  expect(report.qualified).toBe(false);
  expect(only(report, "https")).toEqual([{ category: "https", surface: "workspace" }]);
  expect(only(report, "unreachable")).toEqual(
    ["/sign-in", "/app", "/app/unknown-destination"].map((path) => ({
      category: "unreachable",
      surface: "workspace",
      method: "GET",
      path,
    })),
  );
  expect(only(report, "status")).toEqual([]);
  expect(only(report, "identity")).toEqual([
    { category: "identity", surface: "workspace", expected: candidate, observed: null },
  ]);
  expect(report.identities.workspace).toBeNull();
});

test("rejects a smoke report whose findings are free text", () => {
  const report = {
    candidate,
    qualified: false,
    identities: { api: null, site: null, guest: null, workspace: null },
  };
  expect(() => parseSmokeReport({ ...report, findings: ["workspace GET /sign-in was unreachable."] })).toThrow(
    "Invalid release smoke report.",
  );
});

test("reports a workspace that does not redirect to sign-in and a site page without the noindex header", async () => {
  const stack = await startStack();
  const transport: SmokeTransport = async (method, url) => {
    const observed = await stack(method, url);
    if (observed === undefined) return observed;
    const headers = new Headers(observed.headers);
    if (url.pathname === "/app") headers.delete("location");
    if (url.pathname === "/") headers.delete("x-robots-tag");
    return { ...observed, headers };
  };
  const report = await runReleaseSmoke(plan(), transport);
  expect(report.qualified).toBe(false);
  expect(report.findings).toEqual([
    { category: "indexing", surface: "site", method: "GET", path: "/" },
    { category: "redirect", surface: "workspace", method: "GET", path: "/app", expected: "/sign-in" },
  ]);
});

test("reports an API that answers without the noindex header", async () => {
  const stack = await startStack();
  const transport: SmokeTransport = async (method, url) => {
    const observed = await stack(method, url);
    if (observed === undefined || url.origin !== hosted.api) return observed;
    const headers = new Headers(observed.headers);
    headers.delete("x-robots-tag");
    return { ...observed, headers };
  };
  expect((await runReleaseSmoke(plan(), transport)).findings).toEqual([
    { category: "indexing", surface: "api", method: "GET", path: "/healthz" },
  ]);
});

test("treats every probe as unreachable once the transport's signal is aborted", async () => {
  const controller = new AbortController();
  controller.abort();
  const transport = createHttpTransport({ deadlineMs: 5_000, signal: controller.signal });
  expect(await observeReleaseIdentities(hosted, guestPath, transport)).toEqual({
    api: null,
    site: null,
    guest: null,
    workspace: null,
  });
});

test("describes each finding in one sentence that names the surface and route, never the host", () => {
  const at = { surface: "workspace", method: "GET", path: "/app" } as const;
  const sentences = [
    [
      { category: "redirect", ...at, expected: "/sign-in" },
      "workspace GET /app redirected elsewhere, expected /sign-in.",
    ],
    [
      { category: "cache", ...at, expected: "no-store", observed: null },
      "workspace GET /app sent cache-control nothing, expected no-store.",
    ],
    [
      { category: "cache", ...at, expected: "no-store", observed: "public" },
      "workspace GET /app sent cache-control public, expected no-store.",
    ],
    [{ category: "indexing", ...at }, "workspace GET /app omitted X-Robots-Tag noindex, nofollow."],
    [{ category: "asset", ...at }, "workspace GET /app links no fingerprinted asset."],
    [
      { category: "status", ...at, expected: 302, observed: 200 },
      "workspace GET /app answered 200, expected 302.",
    ],
    [
      { category: "isolation", ...at, expected: 404, observed: 200 },
      "workspace GET /app answered 200, expected 404.",
    ],
    [
      { category: "admin-route", ...at, expected: 404, observed: 403 },
      "workspace GET /app answered 403, expected 404.",
    ],
    [{ category: "https", surface: "api" }, "api origin does not use HTTPS."],
    [
      { category: "identity", surface: "api", expected: candidate, observed: null },
      `api serves no release identity, expected ${candidate}.`,
    ],
  ] satisfies [SmokeFinding, string][];
  expect(sentences.map(([finding]) => describeSmokeFinding(finding))).toEqual(
    sentences.map(([, sentence]) => sentence),
  );
});
