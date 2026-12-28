import { workspaceSessionCookie } from "@acme/auth";
import { afterEach, expect, test } from "vitest";
import { createFetchHarness } from "../../tests/fakes/fetch-harness.ts";
import {
  clearWorkspaceSessionCookie,
  endAllSignInSessions,
  endSignInSession,
  renewWorkspaceSession,
  startSignInSession,
} from "./sign-in-session.ts";

const apiOrigin = "http://127.0.0.1:3999";
const workspace = "http://workspace.localhost:5173";
const target = { apiOrigin, exchangeDeadlineMs: 400 };
const fetchHarness = createFetchHarness();

afterEach(() => {
  fetchHarness.reset();
  fetchHarness.restore();
});

/** An API that grants every exchange and records the authorization each one carried. */
function grantingApi(status = 200) {
  const exchanges: string[] = [];
  fetchHarness.respondWith((input, init) => {
    const request = new Request(input, init);
    exchanges.push(`${new URL(request.url).pathname} ${request.headers.get("authorization") ?? "none"}`);
    return status === 200
      ? Response.json({ token: "granted-token", maxAgeSeconds: 600 })
      : new Response(null, { status });
  });
  fetchHarness.install();
  return exchanges;
}

function signIn(headers: Record<string, string>, method = "POST") {
  return startSignInSession(target, new Request(`${workspace}/sign-in/session`, { method, headers }));
}

const browserSession = { authorization: "Bearer browser-session" };
const sameOrigin = { origin: workspace, ...browserSession, "sec-fetch-site": "same-origin" };

test("accepts only a POST to start a session", async () => {
  const exchanges = grantingApi();
  const reply = await signIn(sameOrigin, "GET");
  expect(reply.status).toBe(405);
  expect(reply.headers.get("allow")).toBe("POST");
  expect(exchanges).toEqual([]);
});

test("refuses a hand-off that is not from the workspace's own origin without asking the API", async () => {
  const exchanges = grantingApi();
  for (const headers of [
    { ...browserSession, "sec-fetch-site": "same-origin" },
    { origin: workspace, "sec-fetch-site": "same-origin" },
    { ...sameOrigin, "sec-fetch-site": "cross-site" },
    { ...sameOrigin, origin: "http://elsewhere.localhost:5173" },
    { ...sameOrigin, origin: "not a url" },
  ]) {
    const reply = await signIn(headers);
    expect(reply.status, JSON.stringify(headers)).toBe(401);
    expect(reply.headers.getSetCookie()).toEqual([]);
  }
  expect(exchanges).toEqual([]);
});

test("refuses a hand-off the API does not grant", async () => {
  const exchanges = grantingApi(401);
  const reply = await signIn(sameOrigin);
  expect(reply.status).toBe(401);
  expect(reply.headers.getSetCookie()).toEqual([]);
  expect(exchanges).toEqual(["/private/session/exchange Bearer browser-session"]);
});

test("sets an insecure session cookie on a plain HTTP workspace that carries no cookies yet", async () => {
  const exchanges = grantingApi();
  const reply = await signIn({ origin: workspace, ...browserSession });
  expect(reply.status).toBe(204);
  expect(reply.headers.getSetCookie()).toEqual([
    `${workspaceSessionCookie}=granted-token; Path=/; HttpOnly; SameSite=Lax; Max-Age=600`,
  ]);
  expect(exchanges).toEqual(["/private/session/exchange Bearer browser-session"]);
});

test("clears each Clerk browser session cookie once and leaves the other cookies alone", async () => {
  grantingApi();
  const reply = await signIn({
    ...sameOrigin,
    cookie: "__session=a; theme=dark; __session_Ab3-x=b; __session=c; __sessions=d; =e",
  });
  expect(reply.status).toBe(204);
  expect(reply.headers.getSetCookie()).toEqual([
    `${workspaceSessionCookie}=granted-token; Path=/; HttpOnly; SameSite=Lax; Max-Age=600`,
    "__session=; Path=/; Max-Age=0",
    "__session_Ab3-x=; Path=/; Max-Age=0",
  ]);
});

test("sign-out accepts only a same-origin POST, revokes the session, clears cookies and redirects to /sign-in", async () => {
  const warnings: string[] = [];
  const calls: string[] = [];
  fetchHarness.respondWith((input, init) => {
    const request = new Request(input, init);
    calls.push(`${request.method} ${new URL(request.url).pathname} ${request.headers.get("authorization")}`);
    return new Response(null, { status: 204 });
  });
  fetchHarness.install();
  const signOutTarget = {
    apiOrigin,
    revokeDeadlineMs: 400,
    warn: (message: string) => warnings.push(message),
  };
  const signOut = (headers: Record<string, string>, method = "POST") =>
    endSignInSession(signOutTarget, new Request(`${workspace}/sign-out`, { method, headers }));

  const methodNotAllowed = await signOut({ origin: workspace, "sec-fetch-site": "same-origin" }, "GET");
  expect(methodNotAllowed.status).toBe(405);
  expect(methodNotAllowed.headers.get("allow")).toBe("POST");

  for (const headers of [
    { "sec-fetch-site": "same-origin", cookie: `${workspaceSessionCookie}=t` },
    { origin: workspace, "sec-fetch-site": "cross-site", cookie: `${workspaceSessionCookie}=t` },
    { origin: "http://elsewhere.localhost:5173", cookie: `${workspaceSessionCookie}=t` },
    { origin: "not a url", cookie: `${workspaceSessionCookie}=t` },
  ]) {
    const refused = await signOut(headers);
    expect(refused.status, JSON.stringify(headers)).toBe(401);
    expect(refused.headers.getSetCookie()).toEqual([]);
  }
  expect(calls).toEqual([]);

  const reply = await signOut({
    origin: workspace,
    "sec-fetch-site": "same-origin",
    cookie: `${workspaceSessionCookie}=session-tok; __session=a; theme=dark; __session_Ab3=b`,
  });
  expect(reply.status).toBe(303);
  expect(reply.headers.get("location")).toBe("/sign-in");
  expect(reply.headers.getSetCookie()).toEqual([
    clearWorkspaceSessionCookie(false),
    "__session=; Path=/; Max-Age=0",
    "__session_Ab3=; Path=/; Max-Age=0",
  ]);
  expect(calls).toEqual(["POST /private/session/revoke Bearer session-tok"]);
  expect(warnings).toEqual([]);

  fetchHarness.respondWith(() => new Response("canary-session-tok", { status: 503 }));
  const degraded = await signOut({
    origin: workspace,
    "sec-fetch-site": "same-origin",
    cookie: `${workspaceSessionCookie}=canary-session-tok`,
  });
  expect(degraded.status).toBe(303);
  expect(degraded.headers.get("location")).toBe("/sign-in");
  expect(degraded.headers.getSetCookie()).toEqual([clearWorkspaceSessionCookie(false)]);
  expect(warnings).toEqual(["Workspace sign-out could not revoke the session (UPSTREAM_ERROR)."]);

  calls.length = 0;
  const noCookie = await signOut({ origin: workspace, "sec-fetch-site": "same-origin" });
  expect(noCookie.status).toBe(303);
  expect(noCookie.headers.get("location")).toBe("/sign-in");
  expect(noCookie.headers.getSetCookie()).toEqual([clearWorkspaceSessionCookie(false)]);
  expect(calls).toEqual([]);
});

test("renews a workspace session and reports renewed, rejected or unavailable outcomes", async () => {
  const calls: string[] = [];
  fetchHarness.respondWith((input, init) => {
    const request = new Request(input, init);
    calls.push(`${request.method} ${new URL(request.url).pathname} ${request.headers.get("authorization")}`);
    return Response.json({
      token: "renewed-token",
      expiresAt: "2026-12-28T18:00:00.000Z",
      maxAgeSeconds: 500_000,
    });
  });
  fetchHarness.install();
  const renewalTarget = { apiOrigin, renewDeadlineMs: 400 };
  expect(await renewWorkspaceSession(renewalTarget, "Bearer old-token")).toEqual({
    kind: "renewed",
    grant: { token: "renewed-token", expiresAt: "2026-12-28T18:00:00.000Z", maxAgeSeconds: 500_000 },
  });
  expect(calls).toEqual(["POST /private/session/renew Bearer old-token"]);

  fetchHarness.respondWith(() => new Response(null, { status: 401 }));
  expect(await renewWorkspaceSession(renewalTarget, "Bearer old-token")).toEqual({ kind: "rejected" });

  fetchHarness.respondWith(() => new Response(null, { status: 503 }));
  expect(await renewWorkspaceSession(renewalTarget, "Bearer old-token")).toEqual({ kind: "unavailable" });
});

test("sign-out-everywhere accepts only a same-origin POST with a session cookie, revokes all sessions and clears cookies only on 204", async () => {
  const warnings: string[] = [];
  const calls: string[] = [];
  fetchHarness.respondWith((input, init) => {
    const request = new Request(input, init);
    calls.push(`${request.method} ${new URL(request.url).pathname} ${request.headers.get("authorization")}`);
    return new Response(null, { status: 204 });
  });
  fetchHarness.install();
  const revokeTarget = {
    apiOrigin,
    revokeDeadlineMs: 400,
    warn: (message: string) => warnings.push(message),
  };
  const revokeAll = (headers: Record<string, string>, method = "POST") =>
    endAllSignInSessions(revokeTarget, new Request(`${workspace}/sign-out/everywhere`, { method, headers }));

  const methodNotAllowed = await revokeAll({ origin: workspace, "sec-fetch-site": "same-origin" }, "GET");
  expect(methodNotAllowed.status).toBe(405);
  expect(methodNotAllowed.headers.get("allow")).toBe("POST");

  for (const headers of [
    { "sec-fetch-site": "same-origin", cookie: `${workspaceSessionCookie}=t` },
    { origin: workspace, "sec-fetch-site": "cross-site", cookie: `${workspaceSessionCookie}=t` },
    { origin: "http://elsewhere.localhost:5173", cookie: `${workspaceSessionCookie}=t` },
    { origin: workspace, "sec-fetch-site": "same-origin" },
  ]) {
    const refused = await revokeAll(headers);
    expect(refused.status, JSON.stringify(headers)).toBe(401);
    expect(refused.headers.getSetCookie()).toEqual([]);
  }
  expect(calls).toEqual([]);

  const ok = await revokeAll({
    origin: workspace,
    "sec-fetch-site": "same-origin",
    cookie: `${workspaceSessionCookie}=session-tok; __session=a; theme=dark; __session_Ab3=b`,
  });
  expect(ok.status).toBe(204);
  expect(ok.headers.getSetCookie()).toEqual([
    clearWorkspaceSessionCookie(false),
    "__session=; Path=/; Max-Age=0",
    "__session_Ab3=; Path=/; Max-Age=0",
  ]);
  expect(calls).toEqual(["POST /private/session/revoke-all Bearer session-tok"]);
  expect(warnings).toEqual([]);

  fetchHarness.respondWith(() => new Response("canary-session-tok", { status: 503 }));
  const unavailable = await revokeAll({
    origin: workspace,
    "sec-fetch-site": "same-origin",
    cookie: `${workspaceSessionCookie}=canary-session-tok`,
  });
  expect(unavailable.status).toBe(503);
  expect(unavailable.headers.getSetCookie()).toEqual([]);
  expect(warnings).toEqual(["Workspace sign-out-everywhere could not revoke sessions (UPSTREAM_ERROR)."]);

  fetchHarness.respondWith(() => new Response(null, { status: 401 }));
  const unauthorized = await revokeAll({
    origin: workspace,
    "sec-fetch-site": "same-origin",
    cookie: `${workspaceSessionCookie}=canary-session-tok`,
  });
  expect(unauthorized.status).toBe(401);
  expect(unauthorized.headers.getSetCookie()).toEqual([]);
});
