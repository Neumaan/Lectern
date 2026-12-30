import { workspaceSessionCookie } from "@acme/auth";
import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { expect } from "vitest";
import type { createFetchHarness } from "../../../tests/fakes/fetch-harness.ts";
import type { createLocalHttpServerHarness } from "../../../tests/fakes/local-http-server.ts";
import { createAssetsBinding } from "../../../tests/fakes/workers-assets.ts";
import { createWorkspaceWorker } from "../worker.ts";
import { guardWorkspace } from "../workspace-access.ts";

type FetchHarness = ReturnType<typeof createFetchHarness>;

export const apiOrigin = "http://127.0.0.1:3999";
export const workspace = "http://workspace.localhost:5173";
export const signedInCookie = `${workspaceSessionCookie}=session-token`;
export const workerOrigin = "https://app-staging.example.test";
export const workerApiOrigin = "https://api-staging.example.test";
export const testRelease = "5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e";
export const defaultGuardLimits = {
  handoffDeadlineMs: 5000,
  exchangeDeadlineMs: 400,
  checkDeadlineMs: 300,
  shellDeadlineMs: 3000,
  clerkRequestDeadlineMs: 5000,
  maxRequestBytes: 4096,
  themeCookieMaxAgeSeconds: 600,
};
export const testProxySecret = "synthetic-workspace-proxy-secret-0001";

export function requestPath(input: RequestInfo | URL) {
  return new URL(input instanceof Request ? input.url : String(input)).pathname;
}

export function recordAuthCalls(
  harness: FetchHarness,
  response: () => Response = () => new Response(null, { status: 204 }),
) {
  const calls: string[] = [];
  harness.respondWith((input, init) => {
    const request = new Request(input, init);
    calls.push(`${request.method} ${requestPath(request.url)} ${request.headers.get("authorization")}`);
    return response();
  });
  harness.install();
  return calls;
}

export async function expectRefusedAll(
  run: (headers: Record<string, string>) => Promise<Response>,
  cases: readonly Record<string, string>[],
) {
  for (const headers of cases) {
    const reply = await run(headers);
    expect(reply.status, JSON.stringify(headers)).toBe(401);
    expect(reply.headers.getSetCookie()).toEqual([]);
  }
}

export function expectRedirectToSignIn(decision: { kind: string; response?: Response }) {
  expect(decision.kind).toBe("response");
  if (decision.kind === "response" && decision.response) {
    expect([decision.response.status, decision.response.headers.get("location")]).toEqual([302, "/sign-in"]);
  }
}

export function startWorkerFixture(bindings: Record<string, string | undefined> = {}) {
  const reports: string[] = [];
  const assets = createAssetsBinding({
    "/index.html": "workspace shell",
    "/sign-in.html": "sign-in shell",
    "/assets/app.js": "bundle",
  });
  const worker = createWorkspaceWorker((error) => reports.push(error.message));
  const env = {
    ASSETS: assets,
    APP_ENVIRONMENT: "staging",
    API_ORIGIN: workerApiOrigin,
    PUBLIC_SITE_ORIGIN: "https://site.example.test",
    RELEASE: testRelease,
    WORKSPACE_PROXY_SECRET: testProxySecret,
    ...bindings,
  };
  const visit = (path: string, init?: RequestInit) =>
    worker.fetch(new Request(`${workerOrigin}${path}`, init), env);
  return { assets, reports, visit };
}

export async function startAccessGuard(server: ReturnType<typeof createLocalHttpServerHarness>, release?: string) {
  const warnings: string[] = [];
  const guard = guardWorkspace({
    apiOrigin,
    development: false,
    limits: defaultGuardLimits,
    logger: { warn: (m) => warnings.push(m) },
    proxySecret: testProxySecret,
    release,
  });
  const origin = await server.start((req, res) => guard(req, res, () => res.end(`document ${req.url ?? ""}`)));
  return { origin, warnings };
}

export type HttpReply = {
  status: number;
  location: string | undefined;
  body: string;
  headers: IncomingHttpHeaders;
};

export function visitHttp(
  url: string,
  init: { method?: string; headers?: Record<string, string>; body?: string } = {},
): Promise<HttpReply> {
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

export function makeSessionState(token: string, domain: string) {
  return {
    origins: [],
    cookies: [
      {
        name: workspaceSessionCookie,
        value: token,
        domain,
        path: "/",
        expires: -1,
        httpOnly: true,
        secure: false,
        sameSite: "Lax" as const,
      },
    ],
  };
}
