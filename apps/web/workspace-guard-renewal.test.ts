import { privateSessionRenewFailureHeader } from "@acme/api-contract";
import { workspaceSessionCookie } from "@acme/auth";
import { afterEach, expect, test } from "vitest";
import { frontendClerkToken } from "../../tests/fakes/clerk.ts";
import { createFetchHarness } from "../../tests/fakes/fetch-harness.ts";
import {
  defaultGuardLimits,
  expectRedirectToSignIn,
  recordAuthCalls,
  requestPath,
} from "./tests/server-helpers.ts";
import { guardRequest, type WorkspaceGuard } from "./workspace-guard.ts";

const fetchHarness = createFetchHarness();
const guard = (now?: () => Date): WorkspaceGuard => ({
  publicSiteOrigin: "https://site.example.test",
  apiOrigin: "http://127.0.0.1:3999",
  development: false,
  limits: defaultGuardLimits,
  logger: { warn: () => undefined },
  release: "5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e",
  ...(now === undefined ? {} : { now }),
});

afterEach(() => {
  fetchHarness.reset();
  fetchHarness.restore();
});

const iat = Date.parse("2026-12-28T10:00:00.000Z") / 1_000;
const exp = iat + 28_800;
const token = frontendClerkToken("https://app.example.test", "guard", "user_guard", { iat, exp });
const cookieHeader = { cookie: `lectern_session=${token}`, accept: "text/html" };
const renewedBody = { token: "renewed-jwt", expiresAt: "2026-12-28T22:00:00.000Z", maxAgeSeconds: 590_400 };
const visitAt = (secondsAfterIat: number, path = "/app", headers: Record<string, string> = cookieHeader) =>
  guardRequest(
    guard(() => new Date((iat + secondsAfterIat) * 1_000)),
    new Request(new URL(path, "https://app.example.test"), { headers }),
  );

function trackPaths(handler: (path: string) => Response) {
  const calls: string[] = [];
  fetchHarness.respondWith((input) => {
    const path = requestPath(input);
    calls.push(path);
    return handler(path);
  });
  fetchHarness.install();
  return calls;
}

test.each([
  ["https://app.example.test", "; Secure"],
  ["http://workspace.localhost:5173", ""],
])("the public site sees true when %s silently renews an expired customer token", async (host, suffix) => {
  const calls = trackPaths(() => Response.json(renewedBody));
  const { decision, headers } = await visitAt(28_860, `${host}/sign-in/session/status`, {
    ...cookieHeader,
    origin: "https://site.example.test",
  });
  if (decision.kind !== "response") throw new Error("Expected a session flag");
  expect(await decision.response.json()).toBe(true);
  expect(calls).toEqual(["/private/session/renew"]);
  expect(headers.getSetCookie()).toEqual([
    `lectern_session=renewed-jwt; Path=/; HttpOnly; SameSite=Lax; Max-Age=590400${suffix}`,
  ]);
});

test("checks /private/session while fresh and renews proactively below half lifetime", async () => {
  const freshCalls = trackPaths(() => new Response(null, { status: 204 }));
  const fresh = await visitAt(10_000);
  expect([fresh.decision, fresh.headers.getSetCookie(), freshCalls]).toEqual([
    { kind: "document", path: "/index.html" },
    [],
    ["/private/session"],
  ]);

  const renewCalls = trackPaths((path) =>
    path === "/private/session/renew" ? Response.json(renewedBody) : new Response(null, { status: 204 }),
  );
  const proactive = await visitAt(15_000);
  expect(proactive.decision).toEqual({ kind: "document", path: "/index.html" });
  expect(proactive.headers.getSetCookie()).toEqual([
    "lectern_session=renewed-jwt; Path=/; HttpOnly; SameSite=Lax; Max-Age=590400; Secure",
  ]);
  expect(renewCalls).toEqual(["/private/session/renew"]);
});

test("falls back to /private/session on staff_non_renewable, but redirects immediately on max_age_reached", async () => {
  const staffCalls = trackPaths((path) =>
    path === "/private/session/renew"
      ? new Response(null, { status: 401, headers: { [privateSessionRenewFailureHeader]: "staff_non_renewable" } })
      : new Response(null, { status: 204 }),
  );
  const staff = await visitAt(20_000);
  expect([staff.decision, staff.headers.getSetCookie(), staffCalls]).toEqual([
    { kind: "document", path: "/index.html" },
    [],
    ["/private/session/renew", "/private/session"],
  ]);

  const maxAgeCalls = trackPaths((path) =>
    path === "/private/session/renew"
      ? new Response(null, { status: 401, headers: { [privateSessionRenewFailureHeader]: "max_age_reached" } })
      : new Response(null, { status: 204 }),
  );
  const maxAge = await visitAt(20_000);
  expectRedirectToSignIn(maxAge.decision);
  expect(maxAge.headers.getSetCookie()).toEqual([
    "lectern_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure",
  ]);
  expect(maxAgeCalls).toEqual(["/private/session/renew"]);
});

test("clears expired token on refused renewal, renews reactively on 401, and preserves cookie on 503", async () => {
  const expiredCalls = trackPaths(() => new Response(null, { status: 401 }));
  const expired = await visitAt(28_860);
  expectRedirectToSignIn(expired.decision);
  expect(expired.headers.getSetCookie()).toEqual([
    "lectern_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure",
  ]);
  expect(expiredCalls).toEqual(["/private/session/renew"]);

  const reactiveCalls = trackPaths((path) =>
    path === "/private/session" ? new Response(null, { status: 401 }) : Response.json(renewedBody),
  );
  const reactive = await visitAt(100);
  expect(reactive.decision).toEqual({ kind: "document", path: "/index.html" });
  expect(reactive.headers.getSetCookie()).toEqual([
    "lectern_session=renewed-jwt; Path=/; HttpOnly; SameSite=Lax; Max-Age=590400; Secure",
  ]);
  expect(reactiveCalls).toEqual(["/private/session", "/private/session/renew"]);

  const transientCalls = trackPaths(() => new Response(null, { status: 503 }));
  const transient = await visitAt(28_860);
  expect([transient.headers.getSetCookie(), transientCalls]).toEqual([[], ["/private/session/renew"]]);
});

test("keeps a live session signed in while renewal is unavailable", async () => {
  const calls = trackPaths(
    (path) => new Response(null, { status: path === "/private/session/renew" ? 503 : 204 }),
  );
  const result = await visitAt(15_000);
  expect([result.decision, result.headers.getSetCookie(), calls]).toEqual([
    { kind: "document", path: "/index.html" },
    [],
    ["/private/session/renew", "/private/session"],
  ]);
});

/** Answers 401 to the first session token, and records the credential each forwarded call carried. */
function expiredSessionApi(renewal: () => Response) {
  const calls: string[] = [];
  fetchHarness.respondWith((input, init) => {
    const request = new Request(input, init);
    const path = requestPath(request.url);
    const session = request.headers.get("authorization") === "Bearer renewed-jwt" ? "renewed" : "first";
    calls.push(`${path} ${session}`);
    if (path === "/private/session/renew") return renewal();
    return session === "renewed"
      ? Response.json({ json: { theme: "dark" } })
      : new Response(null, { status: 401 });
  });
  fetchHarness.install();
  return calls;
}

async function callAt(secondsAfterIat: number, path = "/private/rpc/account/preferences/get") {
  const { decision } = await guardRequest(
    guard(() => new Date((iat + secondsAfterIat) * 1_000)),
    new Request(`https://app.example.test${path}`, {
      method: "POST",
      headers: {
        origin: "https://app.example.test",
        "sec-fetch-site": "same-origin",
        cookie: `lectern_session=${token}`,
      },
      body: "{}",
    }),
  );
  if (decision.kind !== "response") throw new Error("Expected the guard to answer the call.");
  return [decision.response.status, decision.response.headers.getSetCookie()];
}

test("a page open past its session's lifetime renews once and sends its call again", async () => {
  const rpc = "/private/rpc/account/preferences/get";
  const renewed = expiredSessionApi(() => Response.json(renewedBody));
  expect(await callAt(28_860)).toEqual([
    200,
    ["lectern_session=renewed-jwt; Path=/; HttpOnly; SameSite=Lax; Max-Age=590400; Secure"],
  ]);
  expect(renewed).toEqual([`${rpc} first`, "/private/session/renew first", `${rpc} renewed`]);

  const refused = expiredSessionApi(() => new Response(null, { status: 401 }));
  expect(await callAt(28_860)).toEqual([401, []]);
  expect(refused).toEqual([`${rpc} first`, "/private/session/renew first"]);

  // A live token the API refuses was revoked, and an expired staff session ends rather than renews.
  const revoked = expiredSessionApi(() => Response.json(renewedBody));
  expect(await callAt(100)).toEqual([401, []]);
  expect(await callAt(28_860, "/internal/config/review")).toEqual([401, []]);
  expect(revoked).toEqual([`${rpc} first`, "/internal/config/review first"]);
});

test("sets the workspace img-src CSP for Google avatars only on workspace documents", async () => {
  trackPaths((path) =>
    path === "/private/session"
      ? new Response(null, { status: 204 })
      : new Response("unexpected", { status: 500 }),
  );
  const sessionHeaders = { cookie: "lectern_session=session-token", accept: "text/html" };
  for (const route of ["/app", "/app/settings/preferences", "/app/settings/profile"]) {
    const result = await visitAt(100, route, sessionHeaders);
    expect(result.decision, route).toEqual({ kind: "document", path: "/index.html" });
    expect(result.headers.get("content-security-policy"), route).toBe(
      "img-src 'self' https://lh3.googleusercontent.com",
    );
  }
  expect(
    (await visitAt(100, "/sign-in", { accept: "text/html" })).headers.get("content-security-policy"),
  ).toBeNull();
  const signedOutProfile = await visitAt(100, "/app/settings/profile", { accept: "text/html" });
  expectRedirectToSignIn(signedOutProfile.decision);
  expect(signedOutProfile.headers.get("content-security-policy")).toBeNull();
  expect((await visitAt(100, "/assets/app-1a2b.js", {})).headers.get("content-security-policy")).toBeNull();
});

test("serves /app/settings/security when signed in and forwards POST /sign-out/everywhere", async () => {
  fetchHarness.install();
  expectRedirectToSignIn((await visitAt(100, "/app/settings/security", { accept: "text/html" })).decision);
  const calls = recordAuthCalls(fetchHarness);
  const signedIn = await visitAt(100, "/app/settings/security", {
    cookie: `${workspaceSessionCookie}=s1`,
    accept: "text/html",
  });
  expect(signedIn.decision).toEqual({ kind: "document", path: "/index.html" });
  const revoked = await guardRequest(
    guard(),
    new Request("https://app.example.test/sign-out/everywhere", {
      method: "POST",
      headers: {
        origin: "https://app.example.test",
        "sec-fetch-site": "same-origin",
        cookie: `${workspaceSessionCookie}=s1; __session=a`,
      },
    }),
  );
  if (revoked.decision.kind === "response") {
    expect(revoked.decision.response.status).toBe(204);
    expect(revoked.decision.response.headers.getSetCookie()).toEqual([
      "lectern_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure",
      "__session=; Path=/; Max-Age=0; Secure",
    ]);
  }
  expect(calls).toEqual(["GET /private/session Bearer s1", "POST /private/session/revoke-all Bearer s1"]);
});
