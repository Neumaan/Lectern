import { privateSessionRenewFailureHeader } from "@acme/api-contract";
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
import { apiOrigin, expectRefusedAll, recordAuthCalls, workspace } from "./tests/server-helpers.ts";

const reports: string[] = [];
const target = { apiOrigin, exchangeDeadlineMs: 400, warn: (message: string) => reports.push(message) };
const fetchHarness = createFetchHarness();

afterEach(() => {
  reports.length = 0;
  fetchHarness.reset();
  fetchHarness.restore();
});

function grantingApi(status = 200) {
  return recordAuthCalls(fetchHarness, () =>
    status === 200
      ? Response.json({ token: "granted-token", maxAgeSeconds: 600 })
      : new Response(null, { status }),
  );
}

const signIn = (headers: Record<string, string>, method = "POST") =>
  startSignInSession(target, new Request(`${workspace}/sign-in/session`, { method, headers }));
const browserSession = { authorization: "Bearer browser-session" };
const sameOrigin = { origin: workspace, ...browserSession, "sec-fetch-site": "same-origin" };

test("accepts only a POST to start a session and refuses cross-origin hand-offs", async () => {
  const exchanges = grantingApi();
  const getReply = await signIn(sameOrigin, "GET");
  expect([getReply.status, getReply.headers.get("allow")]).toEqual([405, "POST"]);
  await expectRefusedAll(signIn, [
    { ...browserSession, "sec-fetch-site": "same-origin" },
    { origin: workspace, "sec-fetch-site": "same-origin" },
    { ...sameOrigin, "sec-fetch-site": "cross-site" },
    { ...sameOrigin, origin: "http://elsewhere.localhost:5173" },
    { ...sameOrigin, origin: "not a url" },
  ]);
  expect(exchanges).toEqual([]);
});

test("exchanges valid session, rejects 401, and clears Clerk session cookies once", async () => {
  const denied = grantingApi(401);
  const refused = await signIn(sameOrigin);
  expect([refused.status, refused.headers.getSetCookie()]).toEqual([401, []]);
  expect(denied).toEqual(["POST /private/session/exchange Bearer browser-session"]);

  grantingApi();
  const ok = await signIn({ origin: workspace, ...browserSession });
  expect([ok.status, ok.headers.getSetCookie()]).toEqual([
    204,
    [`${workspaceSessionCookie}=granted-token; Path=/; HttpOnly; SameSite=Lax; Max-Age=600`],
  ]);

  const withCookies = await signIn({
    ...sameOrigin,
    cookie: "__session=a; theme=dark; __session_Ab3-x=b; __session=c; __sessions=d; =e",
  });
  expect(withCookies.headers.getSetCookie()).toEqual([
    `${workspaceSessionCookie}=granted-token; Path=/; HttpOnly; SameSite=Lax; Max-Age=600`,
    "__session=; Path=/; Max-Age=0",
    "__session_Ab3-x=; Path=/; Max-Age=0",
  ]);
});

test("renews a workspace session and parses x-session-renew-failure header on 401", async () => {
  const calls = recordAuthCalls(fetchHarness, () =>
    Response.json({ token: "renewed-token", expiresAt: "2026-12-28T18:00:00.000Z", maxAgeSeconds: 500_000 }),
  );
  const renewalTarget = { apiOrigin, renewDeadlineMs: 400, warn: target.warn };
  expect(await renewWorkspaceSession(renewalTarget, "Bearer old-token")).toEqual({
    kind: "renewed",
    grant: { token: "renewed-token", expiresAt: "2026-12-28T18:00:00.000Z", maxAgeSeconds: 500_000 },
  });
  expect(calls).toEqual(["POST /private/session/renew Bearer old-token"]);

  fetchHarness.respondWith(() => new Response(null, { status: 401 }));
  expect(await renewWorkspaceSession(renewalTarget, "Bearer old-token")).toEqual({ kind: "rejected" });

  fetchHarness.respondWith(
    () => new Response(null, { status: 401, headers: { [privateSessionRenewFailureHeader]: "max_age_reached" } }),
  );
  expect(await renewWorkspaceSession(renewalTarget, "Bearer old-token")).toEqual({
    kind: "rejected",
    reason: "max_age_reached",
  });

  fetchHarness.respondWith(
    () =>
      new Response(null, { status: 401, headers: { [privateSessionRenewFailureHeader]: "staff_non_renewable" } }),
  );
  expect(await renewWorkspaceSession(renewalTarget, "Bearer old-token")).toEqual({
    kind: "rejected",
    reason: "staff_non_renewable",
  });

  fetchHarness.respondWith(() => new Response(null, { status: 503 }));
  expect(await renewWorkspaceSession(renewalTarget, "Bearer old-token")).toEqual({ kind: "unavailable" });
  expect(reports).toEqual([]);

  fetchHarness.respondWith(() => new Response("<html>"));
  expect(await renewWorkspaceSession(renewalTarget, "Bearer old-token")).toEqual({ kind: "unavailable" });
  expect(reports).toEqual(["The session renewal API returned malformed JSON."]);
});

test("a rate-limited sign-in keeps its wait, and an outage never reads as a refusal", async () => {
  const limited = { code: "RATE_LIMITED", message: "Too many requests. Try again later.", requestId: "req-9" };
  fetchHarness.respondWith(() => Response.json(limited, { status: 429, headers: { "retry-after": "42" } }));
  fetchHarness.install();
  const slowed = await signIn(sameOrigin);
  expect([slowed.status, slowed.headers.get("retry-after"), await slowed.json()]).toEqual([429, "42", limited]);
  expect(reports).toEqual([]);

  const failures: [() => Promise<Response>, string][] = [
    [
      () => Promise.resolve(new Response(null, { status: 503 })),
      "Workspace sign-in could not exchange the session (status 503).",
    ],
    [
      () => Promise.reject(new TypeError("offline")),
      "Workspace sign-in could not exchange the session (CONNECTION_FAILED).",
    ],
    [() => Promise.resolve(new Response("<html>")), "The session exchange API returned malformed JSON."],
    [
      () => Promise.resolve(Response.json({ token: "canary-token" })),
      "The session exchange API returned an unexpected body.",
    ],
  ];
  for (const [respond, report] of failures) {
    reports.length = 0;
    fetchHarness.respondWith(respond);
    const reply = await signIn(sameOrigin);
    expect([reply.status, reply.headers.getSetCookie(), reports]).toEqual([503, [], [report]]);
  }
});

test("signing in or out drops the theme the previous account left in the browser", async () => {
  grantingApi();
  const cookie = `${workspaceSessionCookie}=t; app_theme=dark`;
  const started = await signIn({ ...sameOrigin, cookie });
  expect(started.headers.getSetCookie()).toContain("app_theme=; Path=/; Max-Age=0");
  const ended = await endSignInSession(
    { apiOrigin, revokeDeadlineMs: 400 },
    new Request(`${workspace}/sign-out`, { method: "POST", headers: { origin: workspace, cookie } }),
  );
  expect(ended.headers.getSetCookie()).toEqual([
    clearWorkspaceSessionCookie(false),
    "app_theme=; Path=/; Max-Age=0",
  ]);
});

test("sign-out refuses invalid origins/methods, revokes sessions, and degrades cleanly", async () => {
  const warnings: string[] = [];
  const calls = recordAuthCalls(fetchHarness);
  const signOutTarget = { apiOrigin, revokeDeadlineMs: 400, warn: (m: string) => warnings.push(m) };
  const signOut = (headers: Record<string, string>, method = "POST") =>
    endSignInSession(signOutTarget, new Request(`${workspace}/sign-out`, { method, headers }));

  expect((await signOut({ origin: workspace, "sec-fetch-site": "same-origin" }, "GET")).status).toBe(405);
  await expectRefusedAll(signOut, [
    { "sec-fetch-site": "same-origin", cookie: `${workspaceSessionCookie}=t` },
    { origin: workspace, "sec-fetch-site": "cross-site", cookie: `${workspaceSessionCookie}=t` },
    { origin: "http://elsewhere.localhost:5173", cookie: `${workspaceSessionCookie}=t` },
    { origin: "not a url", cookie: `${workspaceSessionCookie}=t` },
  ]);
  expect(calls).toEqual([]);

  const reply = await signOut({
    origin: workspace,
    "sec-fetch-site": "same-origin",
    cookie: `${workspaceSessionCookie}=session-tok; __session=a; theme=dark; __session_Ab3=b`,
  });
  expect([reply.status, reply.headers.get("location")]).toEqual([303, "/sign-in"]);
  expect(reply.headers.getSetCookie()).toEqual([
    clearWorkspaceSessionCookie(false),
    "__session=; Path=/; Max-Age=0",
    "__session_Ab3=; Path=/; Max-Age=0",
  ]);
  expect(calls).toEqual(["POST /private/session/revoke Bearer session-tok"]);
  expect(warnings).toEqual([]);
});

test("sign-out warns on upstream failure and clears cookies even without a session cookie", async () => {
  const warnings: string[] = [];
  const calls = recordAuthCalls(fetchHarness, () => new Response("canary-session-tok", { status: 503 }));
  const signOutTarget = { apiOrigin, revokeDeadlineMs: 400, warn: (m: string) => warnings.push(m) };
  const signOut = (headers: Record<string, string>) =>
    endSignInSession(signOutTarget, new Request(`${workspace}/sign-out`, { method: "POST", headers }));

  const degraded = await signOut({
    origin: workspace,
    "sec-fetch-site": "same-origin",
    cookie: `${workspaceSessionCookie}=canary-session-tok`,
  });
  expect([degraded.status, degraded.headers.get("location"), degraded.headers.getSetCookie()]).toEqual([
    303,
    "/sign-in",
    [clearWorkspaceSessionCookie(false)],
  ]);
  expect(warnings).toEqual(["Workspace sign-out could not revoke the session (UPSTREAM_ERROR)."]);

  calls.length = 0;
  const noCookie = await signOut({ origin: workspace, "sec-fetch-site": "same-origin" });
  expect([noCookie.status, calls]).toEqual([303, []]);
});

test("sign-out-everywhere enforces origin, method, cookie and revokes all sessions on 204", async () => {
  const calls = recordAuthCalls(fetchHarness);
  const revokeAll = (headers: Record<string, string>, method = "POST") =>
    endAllSignInSessions(
      { apiOrigin, revokeDeadlineMs: 400 },
      new Request(`${workspace}/sign-out/everywhere`, { method, headers }),
    );
  expect((await revokeAll({ origin: workspace, "sec-fetch-site": "same-origin" }, "GET")).status).toBe(405);
  await expectRefusedAll(revokeAll, [
    { "sec-fetch-site": "same-origin", cookie: `${workspaceSessionCookie}=t` },
    { origin: workspace, "sec-fetch-site": "cross-site", cookie: `${workspaceSessionCookie}=t` },
    { origin: "http://elsewhere.localhost:5173", cookie: `${workspaceSessionCookie}=t` },
    { origin: workspace, "sec-fetch-site": "same-origin" },
  ]);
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
});

test("sign-out-everywhere preserves cookies on 503 and returns 401 when rejected", async () => {
  const warnings: string[] = [];
  const revokeTarget = { apiOrigin, revokeDeadlineMs: 400, warn: (m: string) => warnings.push(m) };
  const headers = {
    origin: workspace,
    "sec-fetch-site": "same-origin",
    cookie: `${workspaceSessionCookie}=canary-session-tok`,
  };
  fetchHarness.respondWith(() => new Response("canary-session-tok", { status: 503 }));
  fetchHarness.install();
  const unavailable = await endAllSignInSessions(
    revokeTarget,
    new Request(`${workspace}/sign-out/everywhere`, { method: "POST", headers }),
  );
  expect([unavailable.status, unavailable.headers.getSetCookie()]).toEqual([503, []]);
  expect(warnings).toEqual(["Workspace sign-out-everywhere could not revoke sessions (UPSTREAM_ERROR)."]);
  fetchHarness.respondWith(() => new Response(null, { status: 401 }));
  expect(
    (
      await endAllSignInSessions(
        revokeTarget,
        new Request(`${workspace}/sign-out/everywhere`, { method: "POST", headers }),
      )
    ).status,
  ).toBe(401);
});
