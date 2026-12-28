import { workspaceSessionCookie } from "@acme/auth";
import { afterEach, expect, test } from "vitest";
import { createFetchHarness } from "../../tests/fakes/fetch-harness.ts";
import { forwardStaffRequest, MAX_STAFF_PROXY_BODY_BYTES } from "./staff-proxy.ts";

const apiOrigin = "http://127.0.0.1:3999";
const workspace = "http://workspace.localhost:5173";
const target = { apiOrigin, deadlineMs: 400 };
const fetchHarness = createFetchHarness();

afterEach(() => {
  fetchHarness.reset();
  fetchHarness.restore();
});

type CapturedCall = {
  method: string;
  path: string;
  authorization: string | null;
  cookie: string | null;
  origin: string | null;
  contentType: string | null;
  requestId: string | null;
  body: string;
};

function stubApi(handler: (call: CapturedCall) => Response = () => Response.json({ ok: true })) {
  const calls: CapturedCall[] = [];
  fetchHarness.respondWith(async (input, init) => {
    const request = new Request(input, init);
    const call: CapturedCall = {
      method: request.method,
      path: new URL(request.url).pathname,
      authorization: request.headers.get("authorization"),
      cookie: request.headers.get("cookie"),
      origin: request.headers.get("origin"),
      contentType: request.headers.get("content-type"),
      requestId: request.headers.get("x-request-id"),
      body: await request.text(),
    };
    calls.push(call);
    return handler(call);
  });
  fetchHarness.install();
  return calls;
}

const sessionCookie = `${workspaceSessionCookie}=staff-token`;
const sameOriginGet = { "sec-fetch-site": "same-origin", cookie: sessionCookie };
const sameOriginPost = {
  origin: workspace,
  "sec-fetch-site": "same-origin",
  cookie: sessionCookie,
  "content-type": "application/json",
};

test("forwards same-origin GET /internal/config/history and /readyz with cookie as bearer only", async () => {
  const calls = stubApi(() =>
    Response.json({ activeVersion: 1, versions: [], audit: [] }, { headers: { "x-request-id": "req-1" } }),
  );
  const withOrigin = await forwardStaffRequest(
    target,
    new Request(`${workspace}/internal/config/history`, {
      method: "GET",
      headers: { origin: workspace, ...sameOriginGet, "x-request-id": "req-1" },
    }),
  );
  expect(withOrigin.status).toBe(200);
  expect(withOrigin.headers.get("x-request-id")).toBe("req-1");
  expect(await withOrigin.json()).toEqual({ activeVersion: 1, versions: [], audit: [] });

  const browserGet = await forwardStaffRequest(
    target,
    new Request(`${workspace}/internal/config/history`, { method: "GET", headers: sameOriginGet }),
  );
  expect(browserGet.status).toBe(200);

  const readyz = await forwardStaffRequest(
    target,
    new Request(`${workspace}/readyz`, { method: "GET", headers: sameOriginGet }),
  );
  expect(readyz.status).toBe(200);

  expect(calls).toEqual([
    {
      method: "GET",
      path: "/internal/config/history",
      authorization: "Bearer staff-token",
      cookie: null,
      origin: null,
      contentType: null,
      requestId: "req-1",
      body: "",
    },
    {
      method: "GET",
      path: "/internal/config/history",
      authorization: "Bearer staff-token",
      cookie: null,
      origin: null,
      contentType: null,
      requestId: null,
      body: "",
    },
    {
      method: "GET",
      path: "/readyz",
      authorization: "Bearer staff-token",
      cookie: null,
      origin: null,
      contentType: null,
      requestId: null,
      body: "",
    },
  ]);
});

test("forwards POST config commands with body and rejects oversized payloads", async () => {
  const calls = stubApi();
  const payload = JSON.stringify({ settings: { appName: "Studio", artifactTypes: [] } });
  for (const subpath of ["review", "publish", "rollback", "repair-delivery"]) {
    const reply = await forwardStaffRequest(
      target,
      new Request(`${workspace}/internal/config/${subpath}`, {
        method: "POST",
        headers: sameOriginPost,
        body: payload,
      }),
    );
    expect(reply.status).toBe(200);
  }
  expect(calls.map((call) => [call.method, call.path, call.contentType, call.body])).toEqual([
    ["POST", "/internal/config/review", "application/json", payload],
    ["POST", "/internal/config/publish", "application/json", payload],
    ["POST", "/internal/config/rollback", "application/json", payload],
    ["POST", "/internal/config/repair-delivery", "application/json", payload],
  ]);

  const tooLarge = await forwardStaffRequest(
    target,
    new Request(`${workspace}/internal/config/publish`, {
      method: "POST",
      headers: sameOriginPost,
      body: "x".repeat(MAX_STAFF_PROXY_BODY_BYTES + 1),
    }),
  );
  expect(tooLarge.status).toBe(413);
  expect(calls).toHaveLength(4);
});

test("refuses missing origin on POST, cross-site requests, and missing session cookies without calling the API", async () => {
  const calls = stubApi();
  const refused = [
    new Request(`${workspace}/internal/config/history`, { method: "GET", headers: { cookie: sessionCookie } }),
    new Request(`${workspace}/internal/config/history`, {
      method: "GET",
      headers: { "sec-fetch-site": "cross-site", cookie: sessionCookie },
    }),
    new Request(`${workspace}/internal/config/history`, {
      method: "GET",
      headers: { "sec-fetch-site": "same-site", cookie: sessionCookie },
    }),
    new Request(`${workspace}/internal/config/history`, {
      method: "GET",
      headers: { origin: "http://evil.localhost:5173", "sec-fetch-site": "same-origin", cookie: sessionCookie },
    }),
    new Request(`${workspace}/internal/config/history`, {
      method: "GET",
      headers: { "sec-fetch-site": "same-origin" },
    }),
    new Request(`${workspace}/internal/config/publish`, {
      method: "POST",
      headers: { "sec-fetch-site": "same-origin", cookie: sessionCookie },
    }),
    new Request(`${workspace}/internal/config/publish`, {
      method: "POST",
      headers: { origin: "not a url", "sec-fetch-site": "same-origin", cookie: sessionCookie },
    }),
  ];
  for (const request of refused) {
    const reply = await forwardStaffRequest(target, request);
    expect(reply.status, `${request.method} ${request.url}`).toBe(401);
    expect(await reply.text()).toBe("");
  }
  expect(calls).toEqual([]);
});

test("returns 404 for unknown config paths and 405 for mismatched methods", async () => {
  const calls = stubApi();
  const unknown = await forwardStaffRequest(
    target,
    new Request(`${workspace}/internal/config/unknown`, { method: "GET", headers: sameOriginGet }),
  );
  expect(unknown.status).toBe(404);
  const wrongGet = await forwardStaffRequest(
    target,
    new Request(`${workspace}/internal/config/publish`, { method: "GET", headers: sameOriginGet }),
  );
  expect([wrongGet.status, wrongGet.headers.get("allow")]).toEqual([405, "POST"]);
  const wrongPost = await forwardStaffRequest(
    target,
    new Request(`${workspace}/internal/config/history`, { method: "POST", headers: sameOriginPost }),
  );
  expect([wrongPost.status, wrongPost.headers.get("allow")]).toEqual([405, "GET"]);
  expect(calls).toEqual([]);
});

test("passes through typed upstream errors without set-cookie and returns sanitized 503 on transport failure", async () => {
  stubApi(() =>
    Response.json(
      { code: "REVERIFICATION_REQUIRED", message: "Verify second factor.", requestId: "req-mfa" },
      { status: 403, headers: { "x-request-id": "req-mfa", "set-cookie": "leak=1" } },
    ),
  );
  const challenge = await forwardStaffRequest(
    target,
    new Request(`${workspace}/internal/config/history`, { method: "GET", headers: sameOriginGet }),
  );
  expect(challenge.status).toBe(403);
  expect(challenge.headers.get("set-cookie")).toBeNull();
  expect(challenge.headers.get("x-request-id")).toBe("req-mfa");
  expect(await challenge.json()).toEqual({
    code: "REVERIFICATION_REQUIRED",
    message: "Verify second factor.",
    requestId: "req-mfa",
  });

  fetchHarness.respondWith(() => Promise.reject(new TypeError("network down")));
  const unavailable = await forwardStaffRequest(
    target,
    new Request(`${workspace}/internal/config/history`, { method: "GET", headers: sameOriginGet }),
  );
  expect(unavailable.status).toBe(503);
  expect(await unavailable.json()).toEqual({
    code: "SERVICE_UNAVAILABLE",
    message: "The workspace service is unavailable.",
  });
});
