import { workspaceSessionCookie } from "@acme/auth";
import { defaultBranding, defaultLocalization, defaultPublicContent } from "@acme/config";
import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { connect } from "node:net";
import { afterEach, expect, test, vi } from "vitest";
import { createFetchHarness } from "../../tests/fakes/fetch-harness.ts";
import { createLocalHttpServerHarness } from "../../tests/fakes/local-http-server.ts";
import { guardWorkspace } from "./workspace-access.ts";

const apiOrigin = "http://127.0.0.1:3999";
const limits = {
  handoffDeadlineMs: 5000,
  exchangeDeadlineMs: 400,
  checkDeadlineMs: 300,
  shellDeadlineMs: 3000,
  clerkRequestDeadlineMs: 5000,
};
const fetchHarness = createFetchHarness();
const server = createLocalHttpServerHarness();

afterEach(async () => {
  vi.useRealTimers();
  fetchHarness.reset();
  fetchHarness.restore();
  await server.close();
});

type Reply = { status: number; location: string | undefined; body: string; headers: IncomingHttpHeaders };

async function startGuard(release?: string) {
  const warnings: string[] = [];
  const guard = guardWorkspace({
    apiOrigin,
    development: false,
    limits,
    logger: { warn: (m) => warnings.push(m) },
    release,
  });
  const origin = await server.start((request, response) => {
    guard(request, response, () => response.end(`document ${request.url ?? ""}`));
  });
  return { origin, warnings };
}

/** Uses node:http so the visitor's request does not pass through the fake fetch the guard calls. */
function visit(
  url: string,
  init: { method?: string; headers?: Record<string, string>; body?: string } = {},
): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const outgoing = httpRequest(url, { method: init.method ?? "GET", headers: init.headers }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk: string) => {
        body += chunk;
      });
      response.on("end", () =>
        resolve({
          status: response.statusCode ?? 0,
          location: response.headers.location,
          body,
          headers: response.headers,
        }),
      );
    });
    outgoing.on("error", reject);
    outgoing.end(init.body);
  });
}

const signedIn = { cookie: `${workspaceSessionCookie}=session-token`, accept: "text/html" };

/** Posts the browser session to the hand-off route from the workspace's own origin. */
function handOff(origin: string, extra: Record<string, string> = {}) {
  const headers = { origin, authorization: "Bearer browser-session", "sec-fetch-site": "same-origin", ...extra };
  return visit(`${origin}/sign-in/session`, { method: "POST", headers });
}

function apiPath(input: RequestInfo | URL) {
  return new URL(input instanceof Request ? input.url : String(input)).pathname;
}

/** An API that never answers until the caller's deadline aborts the request. */
function stalledApi(calls: string[]) {
  fetchHarness.respondWith(
    (input) =>
      new Promise<Response>((_resolve, reject) => {
        calls.push(apiPath(input));
        if (!(input instanceof Request)) return;
        input.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      }),
  );
}

async function untilCalled(calls: string[]) {
  while (calls.length === 0) await new Promise<void>((resolve) => setImmediate(resolve));
}

/** Sends one request to a stalled API and checks it is answered exactly when `deadlineMs` runs out. */
async function answeredAtDeadline(deadlineMs: number, send: (origin: string) => Promise<Reply>) {
  const calls: string[] = [];
  stalledApi(calls);
  fetchHarness.install();
  const { origin } = await startGuard();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  let reply: Reply | undefined;
  const pending = (async () => {
    reply = await send(origin);
  })();
  await untilCalled(calls);
  await vi.advanceTimersByTimeAsync(deadlineMs - 1);
  expect(reply).toBeUndefined();
  await vi.advanceTimersByTimeAsync(1);
  vi.useRealTimers();
  await pending;
  return { reply, calls };
}

test("the session check on a navigation gives up at the configured deadline and sends the visitor to sign-in", async () => {
  const { reply, calls } = await answeredAtDeadline(limits.checkDeadlineMs, (origin) =>
    visit(`${origin}/app`, { headers: signedIn }),
  );
  expect(reply).toMatchObject({ status: 302, location: "/sign-in" });
  expect(calls).toEqual(["/private/session"]);
});

test("the session exchange gives up at the configured deadline and refuses the sign-in", async () => {
  const { reply, calls } = await answeredAtDeadline(limits.exchangeDeadlineMs, (origin) => handOff(origin));
  expect(reply?.status).toBe(401);
  expect(calls).toEqual(["/private/session/exchange"]);
});

function signedInApi(content: (path: string) => Response | undefined) {
  fetchHarness.respondWith((input) => {
    const path = apiPath(input);
    if (path === "/private/session") return new Response(null, { status: 204 });
    return content(path) ?? new Response("unexpected request", { status: 500 });
  });
  fetchHarness.install();
}

test("a missing workspace page uses the published copy, locale and workspace route", async () => {
  const published = {
    ...defaultPublicContent,
    copy: {
      ...defaultPublicContent.copy,
      notFoundHeading: "Q&A page missing",
      backToWorkspaceLabel: "Open studio",
      titleTemplate: "{appName}: {heading}",
    },
  };
  signedInApi((path) => {
    if (path === "/public/content") return Response.json(published);
    if (path === "/public/localization")
      return Response.json({ ...defaultLocalization, locale: "ar", direction: "rtl" });
    if (path === "/public/branding") return Response.json({ ...defaultBranding, appName: "Studio & Co" });
    return undefined;
  });
  const { origin, warnings } = await startGuard();
  const reply = await visit(`${origin}/app/missing`, { headers: signedIn });
  expect(reply.status).toBe(404);
  expect(reply.body).toBe(
    '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Studio &amp; Co: Q&amp;A page missing</title><main><h1>Q&amp;A page missing</h1><a href="/app">Open studio</a></main></html>',
  );
  expect(warnings).toEqual([]);
});

test("a missing workspace page falls back to the default copy and warns when the content source fails", async () => {
  signedInApi(() => new Response("down", { status: 503 }));
  const { origin, warnings } = await startGuard();
  const reply = await visit(`${origin}/app/missing`, { headers: signedIn });
  expect(reply.status).toBe(404);
  expect(reply.body).toContain('<html lang="en-US" dir="ltr">');
  expect(reply.body).toContain("<title>Page not found | Lectern</title>");
  expect(reply.body).toContain('<h1>Page not found</h1><a href="/app">Back to workspace</a>');
  expect(warnings).toEqual([
    "Workspace not-found page uses the default content: the published content is unavailable (UPSTREAM_ERROR).",
    "Workspace not-found page uses the default localization: the published localization is unavailable (UPSTREAM_ERROR).",
    "Workspace not-found page uses the default branding: the published branding is unavailable (UPSTREAM_ERROR).",
  ]);
});

test("signed-in visitors skip sign-in and reach the workspace document", async () => {
  signedInApi(() => undefined);
  const { origin } = await startGuard();
  expect(await visit(`${origin}/sign-in`, { headers: signedIn })).toMatchObject({ status: 302, location: "/app" });
  expect(await visit(`${origin}/app`, { headers: signedIn })).toMatchObject({
    status: 200,
    body: "document /index.html",
  });
});

test("signed-out visitors reach only the sign-in document", async () => {
  fetchHarness.install();
  const { origin } = await startGuard();
  expect(await visit(`${origin}/app`, { headers: { accept: "text/html" } })).toMatchObject({
    status: 302,
    location: "/sign-in",
  });
  expect(await visit(`${origin}/sign-in`, { headers: { accept: "text/html" } })).toMatchObject({
    status: 200,
    body: "document /sign-in.html",
  });
  expect(fetchHarness.callCount).toBe(0);
});

test("names the release identity on sign-in, redirects and missing pages", async () => {
  const release = "5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e";
  fetchHarness.install();
  const { origin } = await startGuard(release);
  const signIn = await visit(`${origin}/sign-in`, { headers: { accept: "text/html" } });
  expect(signIn.status).toBe(200);
  expect(signIn.headers["x-release-identity"]).toBe(release);
  const redirected = await visit(`${origin}/app/private-destination`, { headers: { accept: "text/html" } });
  expect(redirected.status).toBe(302);
  expect(redirected.location).toBe("/sign-in");
  expect(redirected.headers["x-release-identity"]).toBe(release);
  // A built asset passes on to Vite with the release identity alone.
  const asset = await visit(`${origin}/assets/index-abc123.js`);
  expect([asset.status, asset.body, asset.headers["cache-control"]]).toEqual([
    200,
    "document /assets/index-abc123.js",
    undefined,
  ]);
  expect(asset.headers["x-release-identity"]).toBe(release);
});

test("omits the release identity from an unidentified local build", async () => {
  fetchHarness.install();
  const { origin } = await startGuard();
  const signIn = await visit(`${origin}/sign-in`, { headers: { accept: "text/html" } });
  expect(signIn.headers["x-release-identity"]).toBeUndefined();
});

/** Writes a request as raw bytes, so the test can send a Host header or a method that HTTP clients refuse. */
function rawVisit(origin: string, head: string): Promise<string> {
  const { hostname, port } = new URL(origin);
  return new Promise((resolve, reject) => {
    const socket = connect(Number(port), hostname, () => socket.end(`${head}\r\nConnection: close\r\n\r\n`));
    let reply = "";
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => {
      reply += chunk;
    });
    socket.on("end", () => resolve(reply));
    socket.on("error", reject);
  });
}

const guardHeaderLines = [
  "cache-control: no-store",
  "referrer-policy: no-referrer",
  "x-robots-tag: noindex, nofollow",
  "x-release-identity: 5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e",
];

test("refuses a request whose Host the guard cannot read, instead of serving a document unchecked", async () => {
  fetchHarness.install();
  const { origin } = await startGuard("5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e");
  for (const host of ["a b", "x:99999", "[::1", "a%b"]) {
    const reply = await rawVisit(origin, `GET /index.html HTTP/1.1\r\nHost: ${host}\r\nAccept: text/html`);
    expect(reply.split("\r\n")[0], host).toBe("HTTP/1.1 400 Bad Request");
    const lines = reply.toLowerCase().split("\r\n");
    for (const line of guardHeaderLines) expect(lines, host).toContain(line);
    expect(reply, host).not.toContain("document");
  }
  // HTTP/1.0 allows no Host at all: the guard checks such a request as one to localhost.
  const noHost = (await rawVisit(origin, "GET /app HTTP/1.0\r\nAccept: text/html")).toLowerCase().split("\r\n");
  expect([noHost[0], noHost.includes("location: /sign-in")]).toEqual(["http/1.1 302 found", true]);
  expect(fetchHarness.callCount).toBe(0);
});

// Node hands CONNECT to its `connect` event and its parser refuses TRACK, so only TRACE reaches the middleware.
test("answers methods the Fetch API refuses with a 405 that carries the guard's headers", async () => {
  fetchHarness.install();
  const { origin } = await startGuard("5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e");
  const reply = await rawVisit(origin, "TRACE /app HTTP/1.1\r\nHost: 127.0.0.1");
  expect(reply.split("\r\n")[0]).toBe("HTTP/1.1 405 Method Not Allowed");
  const lines = reply.toLowerCase().split("\r\n");
  for (const line of [...guardHeaderLines, "allow: get, head"]) expect(lines).toContain(line);
  expect(reply).not.toContain("document");
});

test("forwards every cookie the session hand-off sets as its own Set-Cookie header", async () => {
  const exchanges: string[] = [];
  fetchHarness.respondWith((input) => {
    exchanges.push(apiPath(input));
    return Response.json({ token: "granted-token", maxAgeSeconds: 600 });
  });
  fetchHarness.install();
  const { origin } = await startGuard();
  const reply = await handOff(origin, { cookie: "__session=b" });
  expect(reply.status).toBe(204);
  expect(reply.headers["set-cookie"]).toEqual([
    `${workspaceSessionCookie}=granted-token; Path=/; HttpOnly; SameSite=Lax; Max-Age=600`,
    "__session=; Path=/; Max-Age=0",
  ]);
  expect(reply.headers["cache-control"]).toBe("no-store");
  expect(exchanges).toEqual(["/private/session/exchange"]);
});

test("forwards same-origin private RPC bodies and blocks cross-site and oversized requests", async () => {
  const seen: { path: string; authorization: string | null; origin: string | null; body: string }[] = [];
  fetchHarness.respondWith(async (input, init) => {
    const request = new Request(input, init);
    seen.push({
      path: apiPath(request.url),
      authorization: request.headers.get("authorization"),
      origin: request.headers.get("origin"),
      body: await request.text(),
    });
    return Response.json({ json: { theme: "dark" } });
  });
  fetchHarness.install();
  const { origin } = await startGuard();
  const rpcHeaders = {
    origin,
    "sec-fetch-site": "same-origin",
    cookie: `${workspaceSessionCookie}=session-token`,
    "content-type": "application/json",
  };
  const payload = JSON.stringify({ json: { theme: "dark" } });
  const ok = await visit(`${origin}/private/rpc/account/preferences/update`, {
    method: "POST",
    headers: rpcHeaders,
    body: payload,
  });
  expect(ok.status).toBe(200);
  expect(JSON.parse(ok.body)).toEqual({ json: { theme: "dark" } });
  expect(ok.headers["cache-control"]).toBe("no-store");
  expect(seen).toEqual([
    {
      path: "/private/rpc/account/preferences/update",
      authorization: "Bearer session-token",
      origin: null,
      body: payload,
    },
  ]);

  const crossSite = await visit(`${origin}/private/rpc/account/preferences/update`, {
    method: "POST",
    headers: { ...rpcHeaders, "sec-fetch-site": "cross-site" },
    body: payload,
  });
  expect(crossSite.status).toBe(401);
  expect(seen).toHaveLength(1);

  const tooLarge = await visit(`${origin}/private/rpc/account/preferences/update`, {
    method: "POST",
    headers: rpcHeaders,
    body: "a".repeat(1_048_577),
  });
  expect(tooLarge.status).toBe(413);
  expect(seen).toHaveLength(1);
});

test("serves the workspace shell for /app/settings/preferences when signed in", async () => {
  signedInApi(() => undefined);
  const { origin } = await startGuard();
  expect(await visit(`${origin}/app/settings/preferences`, { headers: signedIn })).toMatchObject({
    status: 200,
    body: "document /index.html",
  });
});

function postWithBody(url: string, body: string, headers: Record<string, string>): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const outgoing = httpRequest(url, { method: "POST", headers }, (response) => {
      let responseBody = "";
      response.setEncoding("utf8");
      response.on("data", (chunk: string) => {
        responseBody += chunk;
      });
      response.on("end", () =>
        resolve({
          status: response.statusCode ?? 0,
          location: response.headers.location,
          body: responseBody,
          headers: response.headers,
        }),
      );
    });
    outgoing.on("error", reject);
    outgoing.end(body);
  });
}

test("forwards POST bodies for staff config routes and refuses oversized payloads", async () => {
  const captured: Array<{ path: string; authorization: string | null; body: string }> = [];
  fetchHarness.respondWith(async (input, init) => {
    const request = new Request(input, init);
    captured.push({
      path: new URL(request.url).pathname,
      authorization: request.headers.get("authorization"),
      body: await request.text(),
    });
    return Response.json({ activeVersion: 1, changedFields: ["appName"] });
  });
  fetchHarness.install();
  const { origin } = await startGuard();
  const payload = JSON.stringify({ settings: { appName: "Studio", artifactTypes: [] } });
  const ok = await postWithBody(`${origin}/internal/config/review`, payload, {
    origin,
    "sec-fetch-site": "same-origin",
    "content-type": "application/json",
    cookie: `${workspaceSessionCookie}=staff-token`,
  });
  expect(ok.status).toBe(200);
  expect(ok.headers["cache-control"]).toBe("no-store");
  expect(captured).toEqual([
    { path: "/internal/config/review", authorization: "Bearer staff-token", body: payload },
  ]);

  const oversized = await postWithBody(`${origin}/internal/config/publish`, "x".repeat(1_048_577), {
    origin,
    "sec-fetch-site": "same-origin",
    "content-type": "application/json",
    cookie: `${workspaceSessionCookie}=staff-token`,
  });
  expect(oversized.status).toBe(413);
  expect(oversized.headers["cache-control"]).toBe("no-store");
  expect(captured).toHaveLength(1);
});
