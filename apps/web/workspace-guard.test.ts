import { workspaceSessionCookie } from "@acme/auth";
import { afterEach, expect, test } from "vitest";
import { createFetchHarness } from "../../tests/fakes/fetch-harness.ts";
import { guardRequest, type WorkspaceGuard } from "./workspace-guard.ts";

const fetchHarness = createFetchHarness();
const guard = (development: boolean): WorkspaceGuard => ({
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
