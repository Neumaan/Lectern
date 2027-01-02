import { workspaceSessionCookie } from "@acme/auth";
import { afterEach, expect, test } from "vitest";
import { createFetchHarness } from "../../tests/fakes/fetch-harness.ts";
import { defaultGuardLimits, expectRedirectToSignIn, requestPath } from "./tests/server-helpers.ts";
import { guardRequest, type WorkspaceGuard } from "./workspace-guard.ts";

const fetchHarness = createFetchHarness();
const guard = (development: boolean, warnings: string[] = [], publicSiteOrigin?: string): WorkspaceGuard => ({
  apiOrigin: "http://127.0.0.1:3999",
  development,
  limits: defaultGuardLimits,
  logger: { warn: (message) => warnings.push(message) },
  release: "5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e",
  ...(publicSiteOrigin === undefined ? {} : { publicSiteOrigin }),
});

afterEach(() => {
  fetchHarness.reset();
  fetchHarness.restore();
});

const decide = (path: string, init?: RequestInit, development = false, warnings: string[] = []) =>
  guardRequest(guard(development, warnings), new Request(`https://app.example.test${path}`, init));

const signedInHeaders = { cookie: `${workspaceSessionCookie}=staff-token`, accept: "text/html" };

function stubSessionAndAdmission(accessResponse: () => Response | Promise<Response>) {
  fetchHarness.respondWith((input) => {
    const path = requestPath(input);
    if (path === "/private/session") return new Response(null, { status: 204 });
    if (path === "/internal/staff/access") return accessResponse();
    return new Response("unexpected", { status: 503 });
  });
  fetchHarness.install();
}

test("passes built assets through with only the release header, and source modules only in development", async () => {
  fetchHarness.install();
  const bundle = await decide("/assets/app-1a2b.js");
  expect(bundle.decision).toEqual({ kind: "asset" });
  expect([...bundle.headers]).toEqual([["x-release-identity", "5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e"]]);
  expect((await decide("/src/main.tsx", undefined, true)).decision).toEqual({ kind: "asset" });
  const production = await decide("/src/main.tsx");
  expect([production.decision.kind, production.headers.get("cache-control")]).toEqual(["response", "no-store"]);
  expect((await decide("/assets/app-1a2b.js", { headers: { accept: "text/html" } })).decision.kind).toBe(
    "response",
  );
  expect(fetchHarness.callCount).toBe(0);
});

test("never counts an encoded or HTML path under /assets or /src as an asset", async () => {
  fetchHarness.install();
  for (const path of ["/assets/..%2Findex.html%3F.js", "/assets/%2e%2e%2fsign-in.js"]) {
    const { decision, headers } = await decide(path);
    expectRedirectToSignIn(decision);
    expect(headers.get("cache-control"), path).toBe("no-store");
  }
  for (const path of ["/src/index.html", "/src/sign-in.html/", "/src/%2e%2e/index.html"]) {
    expect((await decide(path, undefined, true)).decision.kind, path).toBe("response");
  }
});

test("names the shell document a signed-out visitor may load, and redirects the rest", async () => {
  fetchHarness.install();
  expect((await decide("/sign-in")).decision).toEqual({ kind: "document", path: "/sign-in.html" });
  expect((await decide("/sign-up?returnTo=%2Fx")).decision).toEqual({ kind: "document", path: "/sign-in.html" });
  expectRedirectToSignIn((await decide("/app?__clerk_ticket=fixture-invitation-valid")).decision);
  const posted = await decide("/app", { method: "POST" });
  if (posted.decision.kind !== "response") throw new Error("Expected a response decision.");
  expect([posted.decision.response.status, posted.decision.response.headers.get("allow")]).toEqual([
    405,
    "GET, HEAD",
  ]);
});

test("clears a rejected lectern_session cookie on 401 and keeps it on transient failure", async () => {
  const cookieHeader = { cookie: "lectern_session=stale-token", accept: "text/html" };
  fetchHarness.respondWith(() => new Response(null, { status: 401 }));
  fetchHarness.install();
  const workspace = await decide("/app", { headers: cookieHeader });
  expectRedirectToSignIn(workspace.decision);
  expect(workspace.headers.getSetCookie()).toEqual([
    "lectern_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure",
  ]);
  const signIn = await decide("/sign-in", { headers: cookieHeader });
  expect(signIn.decision).toEqual({ kind: "document", path: "/sign-in.html" });
  expect(signIn.headers.getSetCookie()).toEqual([
    "lectern_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure",
  ]);
  fetchHarness.respondWith(() => new Response(null, { status: 503 }));
  expect((await decide("/app", { headers: cookieHeader })).headers.getSetCookie()).toEqual([]);
  expect((await decide("/app", { headers: { accept: "text/html" } })).headers.getSetCookie()).toEqual([]);
});

test("gates the staff console on staff admission independently of history access", async () => {
  fetchHarness.install();
  for (const path of ["/admin", "/admin/config"]) {
    expectRedirectToSignIn((await decide(path, { headers: { accept: "text/html" } })).decision);
  }
  expect(fetchHarness.callCount).toBe(0);
  stubSessionAndAdmission(() => new Response(null, { status: 204 }));
  for (const path of ["/admin", "/admin/config", "/admin/"]) {
    expect((await decide(path, { headers: signedInHeaders })).decision, path).toEqual({
      kind: "document",
      path: "/index.html",
    });
  }
  stubSessionAndAdmission(() => new Response(null, { status: 401 }));
  expectRedirectToSignIn((await decide("/admin/config", { headers: signedInHeaders })).decision);
});

test("serves the same opaque 404 on missing routes and denied staff admission", async () => {
  stubSessionAndAdmission(() => new Response(null, { status: 404 }));
  const missing = await decide("/app/missing", { headers: signedInHeaders });
  const denied = await decide("/admin/config", { headers: signedInHeaders });
  if (missing.decision.kind !== "response" || denied.decision.kind !== "response") {
    throw new Error("Expected both decisions to be responses.");
  }
  expect(denied.decision.response.status).toBe(404);
  expect(await denied.decision.response.text()).toBe(await missing.decision.response.text());

  for (const responder of [
    () => new Response(null, { status: 403 }),
    () => Promise.reject(new TypeError("network down")),
  ]) {
    stubSessionAndAdmission(responder);
    const result = await decide("/admin/config", { headers: signedInHeaders });
    if (result.decision.kind !== "response") throw new Error("Expected a response decision.");
    expect(result.decision.response.status).toBe(404);
  }
});

test("includes a valid publicSiteOrigin in workspace content-security-policy and ignores invalid ones", async () => {
  stubSessionAndAdmission(() => new Response(null, { status: 204 }));
  const baseCsp = "img-src 'self' https://lh3.googleusercontent.com";
  const withOrigin = (origin?: string) => (path: string) =>
    guardRequest(
      guard(false, [], origin),
      new Request(`https://app.example.test${path}`, { headers: signedInHeaders }),
    );
  for (const path of ["/admin/config", "/app"]) {
    const allowed = await withOrigin("https://lectern.example.test/preview")(path);
    expect(allowed.headers.get("content-security-policy"), path).toBe(`${baseCsp} https://lectern.example.test`);
  }
  for (const ignored of [
    undefined,
    "",
    "not-a-url",
    "javascript:alert(1)",
    "ftp://files.example.test",
    "https://lh3.googleusercontent.com",
  ]) {
    const result = await withOrigin(ignored)("/admin/config");
    expect(result.headers.get("content-security-policy"), String(ignored)).toBe(baseCsp);
  }
});

test("the billing page preserves only a fixed destination through sign-in", async () => {
  const { decision } = await decide("/app/billing?returnTo=https://evil.example");
  if (decision.kind !== "response") throw new Error("Expected a redirect");
  expect([decision.response.status, decision.response.headers.get("location")]).toEqual([302, "/sign-in#billing"]);
});
