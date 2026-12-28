import { workspaceSessionCookie } from "@acme/auth";
import { afterEach, expect, test } from "vitest";
import { frontendClerkToken } from "../../tests/fakes/clerk.ts";
import { createFetchHarness } from "../../tests/fakes/fetch-harness.ts";
import { guardRequest, type WorkspaceGuard } from "./workspace-guard.ts";

const fetchHarness = createFetchHarness();
const guard = (development: boolean, now?: () => Date): WorkspaceGuard => ({
  apiOrigin: "http://127.0.0.1:3999",
  development,
  limits: {
    handoffDeadlineMs: 5000,
    exchangeDeadlineMs: 400,
    checkDeadlineMs: 300,
    shellDeadlineMs: 3000,
    clerkRequestDeadlineMs: 5000,
  },
  logger: { warn: () => undefined },
  release: "5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e",
  ...(now === undefined ? {} : { now }),
});

afterEach(() => {
  fetchHarness.reset();
  fetchHarness.restore();
});

const decide = (path: string, init?: RequestInit, development = false) =>
  guardRequest(guard(development), new Request(`https://app.example.test${path}`, init));

test("passes built assets through with only the release header, and source modules only in development", async () => {
  fetchHarness.install();
  const bundle = await decide("/assets/app-1a2b.js");
  expect(bundle.decision).toEqual({ kind: "asset" });
  expect([...bundle.headers]).toEqual([["x-release-identity", "5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e"]]);
  expect((await decide("/src/main.tsx", undefined, true)).decision).toEqual({ kind: "asset" });
  const production = await decide("/src/main.tsx");
  expect(production.decision.kind).toBe("response");
  expect(production.headers.get("cache-control")).toBe("no-store");
  // A document request never counts as an asset, whatever its path.
  expect((await decide("/assets/app-1a2b.js", { headers: { accept: "text/html" } })).decision.kind).toBe(
    "response",
  );
  expect(fetchHarness.callCount).toBe(0);
});

test("never counts an encoded or HTML path under /assets as an asset", async () => {
  fetchHarness.install();
  for (const path of ["/assets/..%2Findex.html%3F.js", "/assets/%2e%2e%2fsign-in.js"]) {
    const { decision, headers } = await decide(path);
    expect(decision.kind, path).toBe("response");
    if (decision.kind === "response") expect(decision.response.headers.get("location"), path).toBe("/sign-in");
    expect(headers.get("cache-control"), path).toBe("no-store");
  }
  // In development the source paths are assets, but never an HTML document among them.
  for (const path of ["/src/index.html", "/src/sign-in.html/", "/src/%2e%2e/index.html"]) {
    expect((await decide(path, undefined, true)).decision.kind, path).toBe("response");
  }
});

test("names the shell document a signed-out visitor may load, and redirects the rest", async () => {
  fetchHarness.install();
  expect((await decide("/sign-in")).decision).toEqual({ kind: "document", path: "/sign-in.html" });
  expect((await decide("/sign-up?returnTo=%2Fx")).decision).toEqual({ kind: "document", path: "/sign-in.html" });
  const workspace = await decide("/app?__clerk_ticket=fixture-invitation-valid");
  expect(workspace.decision.kind).toBe("response");
  if (workspace.decision.kind !== "response") return;
  expect([workspace.decision.response.status, workspace.decision.response.headers.get("location")]).toEqual([
    302,
    "/sign-in",
  ]);
  const posted = await decide("/app", { method: "POST" });
  if (posted.decision.kind !== "response") throw new Error("Expected a response decision.");
  expect([posted.decision.response.status, posted.decision.response.headers.get("allow")]).toEqual([
    405,
    "GET, HEAD",
  ]);
});

test("clears a lectern_session cookie that the API rejected with 401, and keeps it on transient failure", async () => {
  const cookieHeader = { cookie: "lectern_session=stale-token", accept: "text/html" };
  fetchHarness.respondWith(() => new Response(null, { status: 401 }));
  fetchHarness.install();

  const workspace = await decide("/app", { headers: cookieHeader });
  expect(workspace.decision.kind).toBe("response");
  if (workspace.decision.kind === "response") {
    expect([workspace.decision.response.status, workspace.decision.response.headers.get("location")]).toEqual([
      302,
      "/sign-in",
    ]);
  }
  expect(workspace.headers.getSetCookie()).toEqual([
    "lectern_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure",
  ]);

  const signIn = await decide("/sign-in", { headers: cookieHeader });
  expect(signIn.decision).toEqual({ kind: "document", path: "/sign-in.html" });
  expect(signIn.headers.getSetCookie()).toEqual([
    "lectern_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure",
  ]);

  fetchHarness.respondWith(() => new Response(null, { status: 503 }));
  const unavailable = await decide("/app", { headers: cookieHeader });
  expect(unavailable.headers.getSetCookie()).toEqual([]);

  const missingCookie = await decide("/app", { headers: { accept: "text/html" } });
  expect(missingCookie.headers.getSetCookie()).toEqual([]);
});

const signedInHeaders = { cookie: `${workspaceSessionCookie}=staff-token`, accept: "text/html" };

function stubSessionAndHistory(historyResponse: () => Response | Promise<Response>) {
  const calls: string[] = [];
  fetchHarness.respondWith((input) => {
    const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
    calls.push(path);
    if (path === "/private/session") return new Response(null, { status: 204 });
    if (path === "/internal/config/history") return historyResponse();
    return new Response("unexpected", { status: 503 });
  });
  fetchHarness.install();
  return calls;
}

test("redirects signed-out visitors on /admin and /admin/config to /sign-in", async () => {
  fetchHarness.install();
  for (const path of ["/admin", "/admin/config"]) {
    const { decision } = await decide(path, { headers: { accept: "text/html" } });
    expect(decision.kind, path).toBe("response");
    if (decision.kind === "response") {
      expect([decision.response.status, decision.response.headers.get("location")], path).toEqual([
        302,
        "/sign-in",
      ]);
    }
  }
  expect(fetchHarness.callCount).toBe(0);
});

test("gates /admin and /admin/config on staff history access and allows REVERIFICATION_REQUIRED through", async () => {
  stubSessionAndHistory(() => Response.json({ activeVersion: 0, versions: [], audit: [] }));
  for (const path of ["/admin", "/admin/config", "/admin/"]) {
    expect((await decide(path, { headers: signedInHeaders })).decision, path).toEqual({
      kind: "document",
      path: "/index.html",
    });
  }

  stubSessionAndHistory(() =>
    Response.json(
      { code: "REVERIFICATION_REQUIRED", message: "Verify second factor.", requestId: "req-mfa" },
      { status: 403 },
    ),
  );
  expect((await decide("/admin/config", { headers: signedInHeaders })).decision).toEqual({
    kind: "document",
    path: "/index.html",
  });

  stubSessionAndHistory(() => new Response(null, { status: 401 }));
  const signedOut = await decide("/admin/config", { headers: signedInHeaders });
  expect(signedOut.decision.kind).toBe("response");
  if (signedOut.decision.kind === "response") {
    expect([signedOut.decision.response.status, signedOut.decision.response.headers.get("location")]).toEqual([
      302,
      "/sign-in",
    ]);
  }
});

test("serves the opaque 404 for unauthorized, forbidden, or failed staff history checks", async () => {
  stubSessionAndHistory(() => new Response(null, { status: 404 }));
  const missing = await decide("/app/missing", { headers: signedInHeaders });
  const denied = await decide("/admin/config", { headers: signedInHeaders });
  expect(missing.decision.kind).toBe("response");
  expect(denied.decision.kind).toBe("response");
  if (missing.decision.kind !== "response" || denied.decision.kind !== "response") return;
  expect(denied.decision.response.status).toBe(404);
  expect(await denied.decision.response.text()).toBe(await missing.decision.response.text());

  for (const responder of [
    () => Response.json({ code: "FORBIDDEN", message: "No.", requestId: "req-f" }, { status: 403 }),
    () => new Response("not json", { status: 403 }),
    () => Promise.reject(new TypeError("network down")),
  ]) {
    stubSessionAndHistory(responder);
    const result = await decide("/admin/config", { headers: signedInHeaders });
    expect(result.decision.kind).toBe("response");
    if (result.decision.kind === "response") expect(result.decision.response.status).toBe(404);
  }
});

test("renews proactively when less than half lifetime remains, reactively after 401, and keeps staff sessions until expiry", async () => {
  const iat = Date.parse("2026-12-28T10:00:00.000Z") / 1_000;
  const lifetime = 28_800;
  const exp = iat + lifetime;
  const token = frontendClerkToken("https://app.example.test", "guard", "user_guard", { iat, exp });
  const cookieHeader = { cookie: `lectern_session=${token}`, accept: "text/html" };
  const calls: string[] = [];
  const renewedBody = {
    token: "renewed-jwt",
    expiresAt: "2026-12-28T22:00:00.000Z",
    maxAgeSeconds: 590_400,
  };

  // More than half lifetime remaining: only /private/session is checked.
  fetchHarness.respondWith((input) => {
    calls.push(new URL(String(input instanceof Request ? input.url : input)).pathname);
    return new Response(null, { status: 204 });
  });
  fetchHarness.install();
  const fresh = await guardRequest(
    guard(false, () => new Date((iat + 10_000) * 1_000)),
    new Request("https://app.example.test/app", { headers: cookieHeader }),
  );
  expect(fresh.decision).toEqual({ kind: "document", path: "/index.html" });
  expect(fresh.headers.getSetCookie()).toEqual([]);
  expect(calls).toEqual(["/private/session"]);

  // Less than half lifetime remaining: renews proactively and updates HttpOnly host-only cookie.
  calls.length = 0;
  fetchHarness.respondWith((input) => {
    const path = new URL(String(input instanceof Request ? input.url : input)).pathname;
    calls.push(path);
    return path === "/private/session/renew" ? Response.json(renewedBody) : new Response(null, { status: 204 });
  });
  const proactive = await guardRequest(
    guard(false, () => new Date((iat + 15_000) * 1_000)),
    new Request("https://app.example.test/app", { headers: cookieHeader }),
  );
  expect(proactive.decision).toEqual({ kind: "document", path: "/index.html" });
  expect(proactive.headers.getSetCookie()).toEqual([
    "lectern_session=renewed-jwt; Path=/; HttpOnly; SameSite=Lax; Max-Age=590400; Secure",
  ]);
  expect(calls).toEqual(["/private/session/renew"]);

  // Staff session: non-expired token refused by renewal falls back to /private/session and stays signed in.
  calls.length = 0;
  fetchHarness.respondWith((input) => {
    const path = new URL(String(input instanceof Request ? input.url : input)).pathname;
    calls.push(path);
    return path === "/private/session/renew"
      ? new Response(null, { status: 401 })
      : new Response(null, { status: 204 });
  });
  const staff = await guardRequest(
    guard(false, () => new Date((iat + 20_000) * 1_000)),
    new Request("https://app.example.test/app", { headers: cookieHeader }),
  );
  expect(staff.decision).toEqual({ kind: "document", path: "/index.html" });
  expect(staff.headers.getSetCookie()).toEqual([]);
  expect(calls).toEqual(["/private/session/renew", "/private/session"]);

  // Expired token refused by renewal clears lectern_session and redirects to /sign-in.
  calls.length = 0;
  const expired = await guardRequest(
    guard(false, () => new Date((exp + 60) * 1_000)),
    new Request("https://app.example.test/app", { headers: cookieHeader }),
  );
  expect(expired.decision.kind).toBe("response");
  if (expired.decision.kind === "response") {
    expect([expired.decision.response.status, expired.decision.response.headers.get("location")]).toEqual([
      302,
      "/sign-in",
    ]);
  }
  expect(expired.headers.getSetCookie()).toEqual([
    "lectern_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure",
  ]);
  expect(calls).toEqual(["/private/session/renew"]);

  // Expired-token 401 from /private/session triggers renewal and updates cookie on 200.
  calls.length = 0;
  fetchHarness.respondWith((input) => {
    const path = new URL(String(input instanceof Request ? input.url : input)).pathname;
    calls.push(path);
    return path === "/private/session" ? new Response(null, { status: 401 }) : Response.json(renewedBody);
  });
  const reactive = await guardRequest(
    guard(false, () => new Date((iat + 100) * 1_000)),
    new Request("https://app.example.test/app", { headers: cookieHeader }),
  );
  expect(reactive.decision).toEqual({ kind: "document", path: "/index.html" });
  expect(reactive.headers.getSetCookie()).toEqual([
    "lectern_session=renewed-jwt; Path=/; HttpOnly; SameSite=Lax; Max-Age=590400; Secure",
  ]);
  expect(calls).toEqual(["/private/session", "/private/session/renew"]);

  // Transient renewal failure preserves the cookie.
  calls.length = 0;
  fetchHarness.respondWith((input) => {
    const path = new URL(String(input instanceof Request ? input.url : input)).pathname;
    calls.push(path);
    return new Response(null, { status: 503 });
  });
  const transient = await guardRequest(
    guard(false, () => new Date((iat + 15_000) * 1_000)),
    new Request("https://app.example.test/app", { headers: cookieHeader }),
  );
  expect(transient.headers.getSetCookie()).toEqual([]);
  expect(calls).toEqual(["/private/session/renew"]);
});

test("sets the workspace img-src CSP for Google avatars only on workspace documents", async () => {
  fetchHarness.respondWith((input) => {
    const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
    return path === "/private/session"
      ? new Response(null, { status: 204 })
      : new Response("unexpected", { status: 500 });
  });
  fetchHarness.install();

  const sessionHeaders = { cookie: "lectern_session=session-token", accept: "text/html" };
  for (const route of ["/app", "/app/settings/preferences", "/app/settings/profile"]) {
    const result = await decide(route, { headers: sessionHeaders });
    expect(result.decision, route).toEqual({ kind: "document", path: "/index.html" });
    expect(result.headers.get("content-security-policy"), route).toBe(
      "img-src 'self' https://lh3.googleusercontent.com",
    );
  }

  const signIn = await decide("/sign-in", { headers: { accept: "text/html" } });
  expect(signIn.decision).toEqual({ kind: "document", path: "/sign-in.html" });
  expect(signIn.headers.get("content-security-policy")).toBeNull();

  const signedOutProfile = await decide("/app/settings/profile", { headers: { accept: "text/html" } });
  expect(signedOutProfile.decision.kind).toBe("response");
  if (signedOutProfile.decision.kind === "response") {
    expect([
      signedOutProfile.decision.response.status,
      signedOutProfile.decision.response.headers.get("location"),
    ]).toEqual([302, "/sign-in"]);
  }
  expect(signedOutProfile.headers.get("content-security-policy")).toBeNull();

  const asset = await decide("/assets/app-1a2b.js");
  expect(asset.headers.get("content-security-policy")).toBeNull();
});

test("serves /app/settings/security to signed-in visitors, redirects signed-out visitors, and forwards POST /sign-out/everywhere", async () => {
  fetchHarness.install();
  const signedOut = await decide("/app/settings/security", { headers: { accept: "text/html" } });
  expect(signedOut.decision.kind).toBe("response");
  if (signedOut.decision.kind === "response") {
    expect([signedOut.decision.response.status, signedOut.decision.response.headers.get("location")]).toEqual([
      302,
      "/sign-in",
    ]);
  }

  const calls: string[] = [];
  fetchHarness.respondWith((input, init) => {
    const request = new Request(input, init);
    calls.push(`${request.method} ${new URL(request.url).pathname} ${request.headers.get("authorization")}`);
    return new Response(null, { status: 204 });
  });

  const signedIn = await decide("/app/settings/security", {
    headers: { cookie: `${workspaceSessionCookie}=s1`, accept: "text/html" },
  });
  expect(signedIn.decision).toEqual({ kind: "document", path: "/index.html" });

  const revoked = await decide("/sign-out/everywhere", {
    method: "POST",
    headers: {
      origin: "https://app.example.test",
      "sec-fetch-site": "same-origin",
      cookie: `${workspaceSessionCookie}=s1; __session=a`,
    },
  });
  expect(revoked.decision.kind).toBe("response");
  if (revoked.decision.kind === "response") {
    expect(revoked.decision.response.status).toBe(204);
    expect(revoked.decision.response.headers.getSetCookie()).toEqual([
      "lectern_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure",
      "__session=; Path=/; Max-Age=0; Secure",
    ]);
  }
  expect(calls).toEqual(["GET /private/session Bearer s1", "POST /private/session/revoke-all Bearer s1"]);
});
