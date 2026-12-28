import { workspaceSessionCookie } from "@acme/auth";
import { afterEach, expect, test, vi } from "vitest";
import { createFetchHarness } from "../../tests/fakes/fetch-harness.ts";
import { createAssetsBinding } from "../../tests/fakes/workers-assets.ts";
import workspaceWorker, { createWorkspaceWorker, loadWorkspaceWorkerEnv } from "./worker.ts";

const origin = "https://app-staging.example.test";
const apiOrigin = "https://api-staging.example.test";
const release = "5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e";
const fetchHarness = createFetchHarness();

afterEach(() => {
  vi.unstubAllGlobals();
  fetchHarness.reset();
  fetchHarness.restore();
});

function startWorker() {
  const reports: string[] = [];
  const assets = createAssetsBinding({
    "/index.html": "workspace shell",
    "/sign-in.html": "sign-in shell",
    "/assets/app.js": "bundle",
  });
  const worker = createWorkspaceWorker((error) => reports.push(error.message));
  const env = { ASSETS: assets, APP_ENVIRONMENT: "staging", API_ORIGIN: apiOrigin, RELEASE: release };
  const visit = (path: string, init?: RequestInit) => worker.fetch(new Request(`${origin}${path}`, init), env);
  return { assets, reports, visit };
}

/** The session check passes, and every published read fails, so a not-found page falls back to its defaults. */
function signedInWithPublicReadsDown() {
  fetchHarness.respondWith((input) =>
    String(input instanceof Request ? input.url : input).endsWith("/private/session")
      ? new Response(null, { status: 204 })
      : new Response("down", { status: 503 }),
  );
  fetchHarness.install();
}

const signedIn = { cookie: `${workspaceSessionCookie}=session-token`, accept: "text/html" };

test("serves the shell documents from the asset binding only after the access check", async () => {
  const calls: string[] = [];
  fetchHarness.respondWith((input) => {
    calls.push(String(input instanceof Request ? input.url : input));
    return new Response(null, { status: 204 });
  });
  fetchHarness.install();
  const { assets, visit } = startWorker();
  const workspace = await visit("/app", { headers: signedIn });
  expect([workspace.status, await workspace.text()]).toEqual([200, "workspace shell"]);
  expect(workspace.headers.get("cache-control")).toBe("no-store");
  expect(workspace.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  expect(workspace.headers.get("x-release-identity")).toBe(release);
  expect(calls).toEqual([`${apiOrigin}/private/session`]);
  const signIn = await visit("/sign-in", { headers: signedIn });
  expect([signIn.status, signIn.headers.get("location")]).toEqual([302, "/app"]);
  const signUp = await visit("/sign-up", { headers: signedIn });
  expect([signUp.status, signUp.headers.get("location")]).toEqual([302, "/app"]);
  expect(assets.requested).toEqual(["/index.html"]);
});

test("sends signed-out visitors to sign-in without asking the API or the assets for the workspace", async () => {
  fetchHarness.install();
  const { assets, visit } = startWorker();
  const workspace = await visit("/app/deck", { headers: { accept: "text/html" } });
  expect([workspace.status, workspace.headers.get("location")]).toEqual([302, "/sign-in"]);
  expect(workspace.headers.get("x-release-identity")).toBe(release);
  const signIn = await visit("/sign-in", { headers: { accept: "text/html" } });
  expect([signIn.status, await signIn.text()]).toEqual([200, "sign-in shell"]);
  expect(signIn.headers.get("cache-control")).toBe("no-store");
  expect(fetchHarness.callCount).toBe(0);
  expect(assets.requested).toEqual(["/sign-in.html"]);
  expect((await visit("/app", { method: "POST" })).status).toBe(405);
});

test("passes built assets to the binding as requested, with only the release header added", async () => {
  fetchHarness.install();
  const { visit } = startWorker();
  const bundle = await visit("/assets/app.js");
  expect([bundle.status, await bundle.text()]).toEqual([200, "bundle"]);
  expect(bundle.headers.get("cache-control")).toBe("public, max-age=0, must-revalidate");
  expect(bundle.headers.get("x-release-identity")).toBe(release);
  expect((await visit("/assets/missing.js")).status).toBe(404);
});

test("sets the workspace session cookie from a same-origin sign-in on the Worker's own host", async () => {
  fetchHarness.respondWith(() => Response.json({ token: "granted-token", maxAgeSeconds: 600 }));
  fetchHarness.install();
  const { visit } = startWorker();
  const headers = { origin, authorization: "Bearer browser-session", "sec-fetch-site": "same-origin" };
  const started = await visit("/sign-in/session", {
    method: "POST",
    headers: { ...headers, cookie: "__session=x" },
  });
  expect(started.status).toBe(204);
  expect(started.headers.getSetCookie()).toEqual([
    `${workspaceSessionCookie}=granted-token; Path=/; HttpOnly; SameSite=Lax; Max-Age=600; Secure`,
    "__session=; Path=/; Max-Age=0; Secure",
  ]);
  const crossSite = { ...headers, origin: "https://elsewhere.example.test" };
  expect((await visit("/sign-in/session", { method: "POST", headers: crossSite })).status).toBe(401);
});

test("forwards same-origin private RPC calls from the Worker and refuses cross-site requests", async () => {
  const seen: {
    url: string;
    authorization: string | null;
    origin: string | null;
    cookie: string | null;
    body: string;
  }[] = [];
  fetchHarness.respondWith(async (input, init) => {
    const request = new Request(input, init);
    seen.push({
      url: request.url,
      authorization: request.headers.get("authorization"),
      origin: request.headers.get("origin"),
      cookie: request.headers.get("cookie"),
      body: await request.text(),
    });
    return Response.json({ json: { theme: "light" } });
  });
  fetchHarness.install();
  const { visit } = startWorker();
  const headers = {
    origin,
    "sec-fetch-site": "same-origin",
    cookie: `${workspaceSessionCookie}=session-token`,
    "content-type": "application/json",
  };
  const body = JSON.stringify({ json: { theme: "light" } });
  const reply = await visit("/private/rpc/account/preferences/update", { method: "POST", headers, body });
  expect(reply.status).toBe(200);
  expect(await reply.json()).toEqual({ json: { theme: "light" } });
  expect(reply.headers.get("cache-control")).toBe("no-store");
  expect(seen).toEqual([
    {
      url: `${apiOrigin}/private/rpc/account/preferences/update`,
      authorization: "Bearer session-token",
      origin: null,
      cookie: null,
      body,
    },
  ]);

  const crossSite = await visit("/private/rpc/account/preferences/update", {
    method: "POST",
    headers: { ...headers, "sec-fetch-site": "cross-site" },
    body,
  });
  expect(crossSite.status).toBe(401);
  expect(seen).toHaveLength(1);
});

test("a refused or failed sign-in and session check carry no token or cookie value back", async () => {
  const credentials = {
    origin,
    "sec-fetch-site": "same-origin",
    accept: "text/html",
    authorization: "Bearer canary-browser-session",
    cookie: `${workspaceSessionCookie}=canary-cookie-value; __session=canary-clerk-cookie`,
  };
  const { reports, visit } = startWorker();
  const answers = [];
  // The API refuses the hand-off, then fails with a body that echoes the credential it was sent.
  for (const status of [401, 503]) {
    fetchHarness.respondWith(() => new Response(`refused canary-browser-session`, { status }));
    fetchHarness.install();
    for (const reply of [
      await visit("/sign-in/session", { method: "POST", headers: credentials }),
      await visit("/app", { headers: credentials }),
    ]) {
      const headers = [...reply.headers].filter(([name]) => !["cache-control", "referrer-policy"].includes(name));
      answers.push({ status: reply.status, headers: Object.fromEntries(headers), body: await reply.text() });
    }
  }
  const refused = { "x-release-identity": release, "x-robots-tag": "noindex, nofollow" };
  const signIn = { status: 401, headers: refused, body: "" };
  const clearedCookie = `${workspaceSessionCookie}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure`;
  const redirectedCleared = {
    status: 302,
    headers: { ...refused, location: "/sign-in", "set-cookie": clearedCookie },
    body: "",
  };
  const redirected = { status: 302, headers: { ...refused, location: "/sign-in" }, body: "" };
  expect(answers).toEqual([signIn, redirectedCleared, signIn, redirected]);
  expect(reports).toEqual([]);
});

test("revokes the session and clears cookies on same-origin POST /sign-out on the Worker", async () => {
  const calls: string[] = [];
  fetchHarness.respondWith((input, init) => {
    const request = new Request(input, init);
    calls.push(`${request.method} ${new URL(request.url).pathname} ${request.headers.get("authorization")}`);
    return new Response(null, { status: 204 });
  });
  fetchHarness.install();
  const { visit } = startWorker();
  const crossSite = await visit("/sign-out", {
    method: "POST",
    headers: {
      origin: "https://elsewhere.example.test",
      "sec-fetch-site": "cross-site",
      cookie: `${workspaceSessionCookie}=session-tok`,
    },
  });
  expect(crossSite.status).toBe(401);
  expect(calls).toEqual([]);

  const signedOut = await visit("/sign-out", {
    method: "POST",
    headers: {
      origin,
      "sec-fetch-site": "same-origin",
      cookie: `${workspaceSessionCookie}=session-tok; __session=x`,
    },
  });
  expect(signedOut.status).toBe(303);
  expect(signedOut.headers.get("location")).toBe("/sign-in");
  expect(signedOut.headers.getSetCookie()).toEqual([
    `${workspaceSessionCookie}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure`,
    "__session=; Path=/; Max-Age=0; Secure",
  ]);
  expect(calls).toEqual(["POST /private/session/revoke Bearer session-tok"]);
});

test("reports a not-found page's fallback copy instead of failing the response", async () => {
  signedInWithPublicReadsDown();
  const { reports, visit } = startWorker();
  const missing = await visit("/app/missing", { headers: signedIn });
  expect(missing.status).toBe(404);
  expect(await missing.text()).toContain("<h1>Page not found</h1>");
  expect(reports).toHaveLength(3);
  expect(reports[0]).toBe(
    "Workspace not-found page uses the default content: the published content is unavailable (UPSTREAM_ERROR).",
  );
});

test("requires an HTTPS API origin and the deployed revision in staging, and defaults both locally", () => {
  expect(() => loadWorkspaceWorkerEnv({ APP_ENVIRONMENT: "staging", RELEASE: release })).toThrow("API_ORIGIN");
  expect(() =>
    loadWorkspaceWorkerEnv({
      APP_ENVIRONMENT: "staging",
      API_ORIGIN: "http://api.example.test",
      RELEASE: release,
    }),
  ).toThrow("API_ORIGIN");
  expect(() => loadWorkspaceWorkerEnv({ APP_ENVIRONMENT: "staging", API_ORIGIN: apiOrigin })).toThrow(
    "RELEASE_IDENTITY",
  );
  expect(loadWorkspaceWorkerEnv({ APP_ENVIRONMENT: "local" })).toMatchObject({
    apiOrigin: "http://127.0.0.1:3000",
    release: undefined,
    limits: { checkDeadlineMs: 2_000, exchangeDeadlineMs: 3_000 },
  });
  expect(
    loadWorkspaceWorkerEnv({ APP_ENVIRONMENT: "local", SESSION_CHECK_DEADLINE_MS: "900" }).limits,
  ).toMatchObject({
    checkDeadlineMs: 900,
  });
});

test("the deployed entry reports fallbacks through workerd's global reportError", async () => {
  const reported: unknown[] = [];
  vi.stubGlobal("reportError", (error: unknown) => reported.push(error));
  signedInWithPublicReadsDown();
  const env = {
    ASSETS: createAssetsBinding({}),
    APP_ENVIRONMENT: "staging",
    API_ORIGIN: apiOrigin,
    RELEASE: release,
  };
  const missing = await workspaceWorker.fetch(new Request(`${origin}/app/missing`, { headers: signedIn }), env);
  expect(missing.status).toBe(404);
  expect(reported.map((error) => (error instanceof Error ? error.message : error))).toEqual([
    "Workspace not-found page uses the default content: the published content is unavailable (UPSTREAM_ERROR).",
    "Workspace not-found page uses the default localization: the published localization is unavailable (UPSTREAM_ERROR).",
    "Workspace not-found page uses the default branding: the published branding is unavailable (UPSTREAM_ERROR).",
  ]);
});

test("gates /admin/config and forwards /internal/config/history through the Worker", async () => {
  const seen: Array<{ path: string; authorization: string | null }> = [];
  fetchHarness.respondWith((input, init) => {
    const request = new Request(input, init);
    const path = new URL(request.url).pathname;
    seen.push({ path, authorization: request.headers.get("authorization") });
    if (path === "/private/session") return new Response(null, { status: 204 });
    if (path === "/internal/config/history") {
      return Response.json({ activeVersion: 1, versions: [], audit: [] });
    }
    return new Response("unexpected", { status: 503 });
  });
  fetchHarness.install();
  const { assets, visit } = startWorker();
  const page = await visit("/admin/config", { headers: signedIn });
  expect([page.status, await page.text()]).toEqual([200, "workspace shell"]);
  expect(page.headers.get("cache-control")).toBe("no-store");
  expect(assets.requested).toEqual(["/index.html"]);

  const proxied = await visit("/internal/config/history", {
    headers: { "sec-fetch-site": "same-origin", cookie: signedIn.cookie },
  });
  expect(proxied.status).toBe(200);
  expect(await proxied.json()).toEqual({ activeVersion: 1, versions: [], audit: [] });
  expect(seen).toEqual([
    { path: "/private/session", authorization: "Bearer session-token" },
    { path: "/internal/config/history", authorization: "Bearer session-token" },
    { path: "/internal/config/history", authorization: "Bearer session-token" },
  ]);
});
