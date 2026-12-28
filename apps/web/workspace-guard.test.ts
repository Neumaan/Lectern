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

test("sets the workspace img-src CSP for Google avatars only on workspace documents", async () => {
  fetchHarness.respondWith((input) => {
    const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
    return path === "/private/session"
      ? new Response(null, { status: 204 })
      : new Response("unexpected", { status: 500 });
  });
  fetchHarness.install();

  const signedInHeaders = { cookie: "lectern_session=session-token", accept: "text/html" };
  for (const route of ["/app", "/app/settings/preferences", "/app/settings/profile"]) {
    const result = await decide(route, { headers: signedInHeaders });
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
