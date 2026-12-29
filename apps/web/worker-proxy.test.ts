import { workspaceClientAddressHeader, workspaceProxySecretHeader } from "@acme/api-contract";
import { workspaceSessionCookie } from "@acme/auth";
import { afterEach, expect, test } from "vitest";
import { createFetchHarness } from "../../tests/fakes/fetch-harness.ts";
import {
  recordAuthCalls,
  requestPath,
  signedInCookie,
  startWorkerFixture,
  testProxySecret,
  testRelease,
  workerApiOrigin,
  workerOrigin,
} from "./tests/server-helpers.ts";

const fetchHarness = createFetchHarness();
const signedIn = { cookie: signedInCookie, accept: "text/html" };

afterEach(() => {
  fetchHarness.reset();
  fetchHarness.restore();
});

test("sets the workspace session cookie from a same-origin sign-in on the Worker's host", async () => {
  fetchHarness.respondWith(() => Response.json({ token: "granted-token", maxAgeSeconds: 600 }));
  fetchHarness.install();
  const { visit } = startWorkerFixture();
  const headers = {
    origin: workerOrigin,
    authorization: "Bearer browser-session",
    "sec-fetch-site": "same-origin",
  };
  const started = await visit("/sign-in/session", {
    method: "POST",
    headers: { ...headers, cookie: "__session=x" },
  });
  expect(started.status).toBe(204);
  expect(started.headers.getSetCookie()).toEqual([
    `${workspaceSessionCookie}=granted-token; Path=/; HttpOnly; SameSite=Lax; Max-Age=600; Secure`,
    "__session=; Path=/; Max-Age=0; Secure",
  ]);
  expect(
    (
      await visit("/sign-in/session", {
        method: "POST",
        headers: { ...headers, origin: "https://elsewhere.example.test" },
      })
    ).status,
  ).toBe(401);
});

type ForwardedRequest = {
  url: string;
  authorization: string | null;
  origin: string | null;
  cookie: string | null;
  body: string;
};

function recordPreferenceRequests() {
  const seen: ForwardedRequest[] = [];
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
  return seen;
}

function recordSessionHeaders() {
  const seen: { path: string; address: string | null; secret: string | null }[] = [];
  fetchHarness.respondWith((input, init) => {
    const request = new Request(input, init);
    seen.push({
      path: requestPath(request.url),
      address: request.headers.get(workspaceClientAddressHeader),
      secret: request.headers.get(workspaceProxySecretHeader),
    });
    return Response.json({ token: "granted-token", maxAgeSeconds: 600 });
  });
  fetchHarness.install();
  return seen;
}

const signInFrom = (address: string, extra: Record<string, string> = {}) => ({
  method: "POST",
  headers: {
    origin: workerOrigin,
    authorization: "Bearer browser-session",
    "sec-fetch-site": "same-origin",
    "cf-connecting-ip": address,
    ...extra,
  },
});

test("names each visitor to the API by Cloudflare's address, never by an address the visitor claims", async () => {
  const seen = recordSessionHeaders();
  const { visit, reports } = startWorkerFixture();
  await visit("/sign-in/session", signInFrom("203.0.113.7"));
  await visit(
    "/sign-in/session",
    signInFrom("2001:db8::9", {
      [workspaceClientAddressHeader]: "198.51.100.1",
      "x-forwarded-for": "198.51.100.2",
    }),
  );
  const path = "/private/session/exchange";
  expect(seen).toEqual([
    { path, address: "203.0.113.7", secret: testProxySecret },
    { path, address: "2001:db8::9", secret: testProxySecret },
  ]);
  expect(reports).toEqual([]);
});

test("reports a missing proxy secret once and then sends no address", async () => {
  const seen = recordSessionHeaders();
  const { visit, reports } = startWorkerFixture({ WORKSPACE_PROXY_SECRET: undefined });
  await visit("/sign-in/session", signInFrom("203.0.113.7"));
  await visit("/sign-in/session", signInFrom("203.0.113.8"));
  expect(seen.map(({ address, secret }) => [address, secret])).toEqual([
    [null, null],
    [null, null],
  ]);
  expect(reports).toEqual([
    "WORKSPACE_PROXY_SECRET is not set, so the API counts every visitor's sign-ins against one address.",
  ]);
});

test("forwards same-origin private RPC calls from the Worker and refuses cross-site requests", async () => {
  const seen = recordPreferenceRequests();
  const { visit } = startWorkerFixture();
  const headers = {
    origin: workerOrigin,
    "sec-fetch-site": "same-origin",
    cookie: signedIn.cookie,
    "content-type": "application/json",
  };
  const body = JSON.stringify({ json: { theme: "light" } });
  const reply = await visit("/private/rpc/account/preferences/update", { method: "POST", headers, body });
  expect([reply.status, reply.headers.get("cache-control")]).toEqual([200, "no-store"]);
  expect(await reply.json()).toEqual({ json: { theme: "light" } });
  expect(seen).toEqual([
    {
      url: `${workerApiOrigin}/private/rpc/account/preferences/update`,
      authorization: "Bearer session-token",
      origin: null,
      cookie: null,
      body,
    },
  ]);
  const denied = await visit("/private/rpc/account/preferences/update", {
    method: "POST",
    headers: { ...headers, "sec-fetch-site": "cross-site" },
    body,
  });
  expect(denied.status).toBe(401);
  expect(seen).toHaveLength(1);
});

test("refused or failed sign-in and session check carry no token or cookie value back", async () => {
  const credentials = {
    origin: workerOrigin,
    "sec-fetch-site": "same-origin",
    accept: "text/html",
    authorization: "Bearer canary-browser-session",
    cookie: `${workspaceSessionCookie}=canary-cookie-value; __session=canary-clerk-cookie`,
  };
  const { reports, visit } = startWorkerFixture();
  const answers = [];
  for (const status of [401, 503]) {
    fetchHarness.respondWith(() => new Response("refused canary-browser-session", { status }));
    fetchHarness.install();
    for (const reply of [
      await visit("/sign-in/session", { method: "POST", headers: credentials }),
      await visit("/app", { headers: credentials }),
    ]) {
      const headers = [...reply.headers].filter(([name]) => !["cache-control", "referrer-policy"].includes(name));
      answers.push({ status: reply.status, headers: Object.fromEntries(headers), body: await reply.text() });
    }
  }
  const refused = { "x-release-identity": testRelease, "x-robots-tag": "noindex, nofollow" };
  const clearedCookie = `${workspaceSessionCookie}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure`;
  expect(answers).toEqual([
    { status: 401, headers: refused, body: "" },
    { status: 302, headers: { ...refused, location: "/sign-in", "set-cookie": clearedCookie }, body: "" },
    { status: 503, headers: refused, body: "" },
    { status: 302, headers: { ...refused, location: "/sign-in" }, body: "" },
  ]);
  expect(reports).toEqual(["Workspace sign-in could not exchange the session (status 503)."]);
});

test("revokes the session and clears cookies on same-origin POST /sign-out on the Worker", async () => {
  const calls = recordAuthCalls(fetchHarness);
  const { visit } = startWorkerFixture();
  const crossSite = await visit("/sign-out", {
    method: "POST",
    headers: { origin: "https://elsewhere.example.test", "sec-fetch-site": "cross-site", cookie: signedIn.cookie },
  });
  expect([crossSite.status, calls]).toEqual([401, []]);
  const signedOut = await visit("/sign-out", {
    method: "POST",
    headers: { origin: workerOrigin, "sec-fetch-site": "same-origin", cookie: `${signedIn.cookie}; __session=x` },
  });
  expect([signedOut.status, signedOut.headers.get("location")]).toEqual([303, "/sign-in"]);
  expect(signedOut.headers.getSetCookie()).toEqual([
    `${workspaceSessionCookie}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure`,
    "__session=; Path=/; Max-Age=0; Secure",
  ]);
  expect(calls).toEqual(["POST /private/session/revoke Bearer session-token"]);
});

test("gates /admin/config and forwards /internal/config/history through the Worker", async () => {
  const seen: Array<{ path: string; authorization: string | null }> = [];
  fetchHarness.respondWith((input, init) => {
    const request = new Request(input, init);
    const path = requestPath(request.url);
    seen.push({ path, authorization: request.headers.get("authorization") });
    if (path === "/private/session" || path === "/internal/staff/access") {
      return new Response(null, { status: 204 });
    }
    return path === "/internal/config/history"
      ? Response.json({ activeVersion: 1, versions: [], audit: [] })
      : new Response("unexpected", { status: 503 });
  });
  fetchHarness.install();
  const { assets, visit } = startWorkerFixture();
  const page = await visit("/admin/config", { headers: signedIn });
  expect([page.status, await page.text(), page.headers.get("cache-control")]).toEqual([
    200,
    "workspace shell",
    "no-store",
  ]);
  expect(assets.requested).toEqual(["/index.html"]);
  const proxied = await visit("/internal/config/history", {
    headers: { "sec-fetch-site": "same-origin", cookie: signedIn.cookie },
  });
  expect([proxied.status, await proxied.json()]).toEqual([200, { activeVersion: 1, versions: [], audit: [] }]);
  expect(seen).toHaveLength(3);
});
