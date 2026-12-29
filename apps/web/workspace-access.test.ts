import { defaultBranding, defaultLocalization, defaultPublicContent } from "@acme/config";
import { connect } from "node:net";
import { afterEach, expect, test, vi } from "vitest";
import { createFetchHarness } from "../../tests/fakes/fetch-harness.ts";
import { createLocalHttpServerHarness } from "../../tests/fakes/local-http-server.ts";
import { requestPath, signedInCookie, startAccessGuard, visitHttp } from "./tests/server-helpers.ts";

const fetchHarness = createFetchHarness();
const server = createLocalHttpServerHarness();
const signedIn = { cookie: signedInCookie, accept: "text/html" };
const startGuard = (release?: string) => startAccessGuard(server, release);

afterEach(async () => {
  vi.useRealTimers();
  fetchHarness.reset();
  fetchHarness.restore();
  await server.close();
});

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

function signedInApi(content: (path: string) => Response | undefined) {
  fetchHarness.respondWith((input) => {
    const path = requestPath(input);
    if (path === "/private/session") return new Response(null, { status: 204 });
    return content(path) ?? new Response("unexpected request", { status: 500 });
  });
  fetchHarness.install();
}

const guardHeaderLines = [
  "cache-control: no-store",
  "referrer-policy: no-referrer",
  "x-robots-tag: noindex, nofollow",
  "x-release-identity: 5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e",
];

test("a missing workspace page uses published copy and locale or falls back with warnings", async () => {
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
  const first = await startGuard();
  const reply = await visitHttp(`${first.origin}/app/missing`, { headers: signedIn });
  expect([reply.status, reply.body]).toEqual([
    404,
    '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Studio &amp; Co: Q&amp;A page missing</title><main><h1>Q&amp;A page missing</h1><a href="/app">Open studio</a></main></html>',
  ]);
  expect(first.warnings).toEqual([]);
  await server.close();
  signedInApi(() => new Response("down", { status: 503 }));
  const second = await startGuard();
  const fallback = await visitHttp(`${second.origin}/app/missing`, { headers: signedIn });
  expect(fallback.status).toBe(404);
  expect(fallback.body).toContain("<title>Page not found | Lectern</title>");
  expect(second.warnings).toHaveLength(3);
});

test("gates signed-in and signed-out navigation and sets release identity headers", async () => {
  const release = "5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e";
  signedInApi(() => undefined);
  const { origin } = await startGuard(release);
  expect((await visitHttp(`${origin}/sign-in`, { headers: signedIn })).location).toBe("/app");
  expect((await visitHttp(`${origin}/app`, { headers: signedIn })).body).toBe("document /index.html");
  expect((await visitHttp(`${origin}/app/settings/preferences`, { headers: signedIn })).body).toBe(
    "document /index.html",
  );
  const out = await visitHttp(`${origin}/app/private`, { headers: { accept: "text/html" } });
  expect([out.status, out.location, out.headers["x-release-identity"]]).toEqual([302, "/sign-in", release]);
  const signIn = await visitHttp(`${origin}/sign-in`, { headers: { accept: "text/html" } });
  expect([signIn.status, signIn.body, signIn.headers["x-release-identity"]]).toEqual([
    200,
    "document /sign-in.html",
    release,
  ]);
  const asset = await visitHttp(`${origin}/assets/index-abc123.js`);
  expect([
    asset.status,
    asset.body,
    asset.headers["cache-control"] ?? null,
    asset.headers["x-release-identity"],
  ]).toEqual([200, "document /assets/index-abc123.js", null, release]);
});

test("refuses unreadable Host headers and unsupported methods with guard headers", async () => {
  fetchHarness.install();
  const { origin } = await startGuard("5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e");
  for (const host of ["a b", "x:99999", "[::1", "a%b"]) {
    const reply = await rawVisit(origin, `GET /index.html HTTP/1.1\r\nHost: ${host}\r\nAccept: text/html`);
    expect(reply.split("\r\n")[0], host).toBe("HTTP/1.1 400 Bad Request");
    const lines = reply.toLowerCase().split("\r\n");
    for (const line of guardHeaderLines) expect(lines, host).toContain(line);
  }
  const trace = await rawVisit(origin, "TRACE /app HTTP/1.1\r\nHost: 127.0.0.1");
  expect(trace.split("\r\n")[0]).toBe("HTTP/1.1 405 Method Not Allowed");
  const lines = trace.toLowerCase().split("\r\n");
  for (const line of [...guardHeaderLines, "allow: get, head"]) expect(lines).toContain(line);
  const noHost = (await rawVisit(origin, "GET /app HTTP/1.0\r\nAccept: text/html")).toLowerCase().split("\r\n");
  expect([noHost[0], noHost.includes("location: /sign-in")]).toEqual(["http/1.1 302 found", true]);
  expect(fetchHarness.callCount).toBe(0);
});
