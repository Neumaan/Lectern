import { afterEach, expect, test, vi } from "vitest";
import { createFetchHarness } from "../../tests/fakes/fetch-harness.ts";
import { createAssetsBinding } from "../../tests/fakes/workers-assets.ts";
import {
  recordAuthCalls,
  signedInCookie,
  startWorkerFixture,
  testProxySecret,
  testRelease,
  workerApiOrigin,
  workerOrigin,
} from "./tests/server-helpers.ts";
import workspaceWorker, { loadWorkspaceWorkerEnv } from "./worker.ts";

const fetchHarness = createFetchHarness();
const signedIn = { cookie: signedInCookie, accept: "text/html" };

afterEach(() => {
  vi.unstubAllGlobals();
  fetchHarness.reset();
  fetchHarness.restore();
});

function signedInWithPublicReadsDown() {
  fetchHarness.respondWith((input) =>
    String(input instanceof Request ? input.url : input).endsWith("/private/session")
      ? new Response(null, { status: 204 })
      : new Response("down", { status: 503 }),
  );
  fetchHarness.install();
}

test("serves the shell documents from the asset binding only after the access check", async () => {
  const calls = recordAuthCalls(fetchHarness);
  const { assets, visit } = startWorkerFixture();
  const workspace = await visit("/app", { headers: signedIn });
  expect([workspace.status, await workspace.text()]).toEqual([200, "workspace shell"]);
  expect(workspace.headers.get("referrer-policy")).toBe("same-origin");
  expect(workspace.headers.get("cache-control")).toBe("no-store");
  expect(workspace.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  expect(workspace.headers.get("x-release-identity")).toBe(testRelease);
  expect(calls).toEqual(["GET /private/session Bearer session-token"]);
  expect((await visit("/sign-in", { headers: signedIn })).headers.get("location")).toBe("/app");
  expect((await visit("/sign-up", { headers: signedIn })).headers.get("location")).toBe("/app");
  expect(assets.requested).toEqual(["/index.html"]);
});

test("sends signed-out visitors to sign-in and passes built assets through", async () => {
  fetchHarness.install();
  const { assets, visit } = startWorkerFixture();
  const workspace = await visit("/app/deck", { headers: { accept: "text/html" } });
  expect([workspace.status, workspace.headers.get("location")]).toEqual([302, "/sign-in"]);
  const signIn = await visit("/sign-in", { headers: { accept: "text/html" } });
  expect([signIn.status, await signIn.text()]).toEqual([200, "sign-in shell"]);
  expect((await visit("/app", { method: "POST" })).status).toBe(405);
  const bundle = await visit("/assets/app.js");
  expect([bundle.status, await bundle.text(), bundle.headers.get("x-release-identity")]).toEqual([
    200,
    "bundle",
    testRelease,
  ]);
  expect((await visit("/assets/missing.js")).status).toBe(404);
  expect(assets.requested).toEqual(["/sign-in.html", "/assets/app.js", "/assets/missing.js"]);
  expect(fetchHarness.callCount).toBe(0);
});

test("reports a not-found page's fallback copy instead of failing the response", async () => {
  signedInWithPublicReadsDown();
  const { reports, visit } = startWorkerFixture();
  const missing = await visit("/app/missing", { headers: signedIn });
  expect(missing.status).toBe(404);
  expect(await missing.text()).toContain("<h1>Page not found</h1>");
  expect(reports).toHaveLength(3);
  expect(reports[0]).toBe(
    "Workspace not-found page uses the default content: the published content is unavailable (UPSTREAM_ERROR).",
  );
});

test("requires an HTTPS API origin and the deployed revision in staging, and defaults both locally", () => {
  expect(() => loadWorkspaceWorkerEnv({ APP_ENVIRONMENT: "staging", RELEASE: testRelease })).toThrow("API_ORIGIN");
  expect(() =>
    loadWorkspaceWorkerEnv({
      APP_ENVIRONMENT: "staging",
      API_ORIGIN: "http://api.example.test",
      RELEASE: testRelease,
    }),
  ).toThrow("API_ORIGIN");
  const origins = { API_ORIGIN: workerApiOrigin, PUBLIC_SITE_ORIGIN: "https://site.example.test" };
  expect(() => loadWorkspaceWorkerEnv({ APP_ENVIRONMENT: "staging", ...origins })).toThrow("RELEASE_IDENTITY");
  expect(loadWorkspaceWorkerEnv({ APP_ENVIRONMENT: "local" })).toMatchObject({
    apiOrigin: "http://127.0.0.1:3000",
    release: undefined,
  });
  expect(
    loadWorkspaceWorkerEnv({ APP_ENVIRONMENT: "local", SESSION_CHECK_DEADLINE_MS: "900" }).limits,
  ).toMatchObject({ checkDeadlineMs: 900 });
});

test("the deployed entry reports fallbacks through workerd's global reportError", async () => {
  const reported: unknown[] = [];
  vi.stubGlobal("reportError", (error: unknown) => reported.push(error));
  signedInWithPublicReadsDown();
  const env = {
    ASSETS: createAssetsBinding({}),
    APP_ENVIRONMENT: "staging",
    API_ORIGIN: workerApiOrigin,
    PUBLIC_SITE_ORIGIN: "https://site.example.test",
    RELEASE: testRelease,
    WORKSPACE_PROXY_SECRET: testProxySecret,
  };
  const missing = await workspaceWorker.fetch(
    new Request(`${workerOrigin}/app/missing`, { headers: signedIn }),
    env,
  );
  expect(missing.status).toBe(404);
  expect(reported.map((error) => (error instanceof Error ? error.message : error))).toEqual([
    "Workspace not-found page uses the default content: the published content is unavailable (UPSTREAM_ERROR).",
    "Workspace not-found page uses the default localization: the published localization is unavailable (UPSTREAM_ERROR).",
    "Workspace not-found page uses the default branding: the published branding is unavailable (UPSTREAM_ERROR).",
  ]);
});
