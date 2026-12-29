import { privateAccessErrors } from "@acme/api-contract";
import { workspaceSessionCookie } from "@acme/auth";
import { afterEach, expect, test, vi } from "vitest";
import { createFetchHarness } from "../../tests/fakes/fetch-harness.ts";
import { forwardPrivateRpc } from "./private-rpc.ts";
import { apiOrigin, signedInCookie, workspace } from "./tests/server-helpers.ts";

const target = {
  apiOrigin,
  deadlineMs: 400,
  maxRequestBytes: 2048,
  now: () => new Date("2026-12-28T10:00:00.000Z"),
  renew: () => Promise.reject(new Error("A token without an expiry must not be renewed.")),
};
const fetchHarness = createFetchHarness();

afterEach(() => {
  vi.useRealTimers();
  fetchHarness.reset();
  fetchHarness.restore();
});

const sameOriginHeaders = {
  origin: workspace,
  "sec-fetch-site": "same-origin",
  cookie: `${signedInCookie}; app_theme=dark`,
  "content-type": "application/json",
  accept: "application/json",
  "accept-language": "ar, en-US;q=0.8",
  "x-request-id": "req-rpc-1",
};

function rpcRequest(
  path = "/private/rpc/account/preferences/update",
  init: { method?: string; headers?: Record<string, string>; body?: string } = {},
) {
  return new Request(`${workspace}${path}`, {
    method: init.method ?? "POST",
    headers: init.headers ?? sameOriginHeaders,
    ...(init.body === undefined ? {} : { body: init.body }),
  });
}

test("accepts only POST for private RPC forwarding", async () => {
  fetchHarness.install();
  const reply = await forwardPrivateRpc(target, rpcRequest(undefined, { method: "GET" }));
  expect(reply.status).toBe(405);
  expect(reply.headers.get("allow")).toBe("POST");
  expect(fetchHarness.callCount).toBe(0);
});

test("refuses cross-site, missing-origin, and sessionless requests with 401", async () => {
  fetchHarness.install();
  for (const headers of [
    { ...sameOriginHeaders, "sec-fetch-site": "cross-site" },
    { ...sameOriginHeaders, "sec-fetch-site": "same-site" },
    { ...sameOriginHeaders, origin: "http://elsewhere.localhost:5173" },
    { ...sameOriginHeaders, origin: "not a url" },
    { "sec-fetch-site": "same-origin", cookie: signedInCookie },
    { origin: workspace, "sec-fetch-site": "same-origin" },
    { origin: workspace, "sec-fetch-site": "same-origin", cookie: "app_theme=dark" },
  ]) {
    const reply = await forwardPrivateRpc(target, rpcRequest(undefined, { headers }));
    expect(reply.status, JSON.stringify(headers)).toBe(401);
    expect(await reply.json()).toEqual(privateAccessErrors.unauthorized);
  }
  expect(fetchHarness.callCount).toBe(0);
});

test("rejects traversal, encoded paths, and bodies over the configured limit", async () => {
  fetchHarness.install();
  for (const path of ["/private/rpc", "/private/rpc/../session", "/private/rpc/%2e%2e/session"]) {
    const reply = await forwardPrivateRpc(target, rpcRequest(path));
    expect(reply.status, path).toBe(404);
    expect(await reply.json()).toEqual(privateAccessErrors.unavailable);
  }
  const oversized = await forwardPrivateRpc(
    target,
    rpcRequest(undefined, { body: "x".repeat(target.maxRequestBytes + 1) }),
  );
  expect(oversized.status).toBe(413);
  expect(fetchHarness.callCount).toBe(0);
});

test("cancels an unbounded request body as soon as the forwarded byte cap is exceeded", async () => {
  let canceled = false;
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(target.maxRequestBytes + 1));
    },
    cancel() {
      canceled = true;
    },
  });
  const init: RequestInit & { duplex: "half" } = {
    method: "POST",
    headers: sameOriginHeaders,
    body,
    duplex: "half",
  };
  fetchHarness.install();
  const request = new Request(`${workspace}/private/rpc/account/preferences/update`, init);
  const reply = await forwardPrivateRpc(target, request);
  expect([reply.status, canceled, fetchHarness.callCount]).toEqual([413, true, 0]);
});

test("forwards body, accept-language, x-request-id and bearer token while stripping origin and cookies", async () => {
  const seen: { url: string; method: string; headers: Headers; body: string }[] = [];
  fetchHarness.respondWith(async (input, init) => {
    const request = new Request(input, init);
    seen.push({ url: request.url, method: request.method, headers: request.headers, body: await request.text() });
    return new Response(JSON.stringify({ json: { theme: "dark" } }), {
      status: 200,
      headers: {
        "content-type": "application/json",
        "retry-after": "12",
        "x-request-id": "req-rpc-1",
        "set-cookie": `${workspaceSessionCookie}=should-not-leak`,
      },
    });
  });
  fetchHarness.install();
  const payload = JSON.stringify({ json: { theme: "dark" } });
  const reply = await forwardPrivateRpc(target, rpcRequest(undefined, { body: payload }));
  expect([reply.status, reply.headers.get("retry-after"), reply.headers.get("x-request-id")]).toEqual([
    200,
    "12",
    "req-rpc-1",
  ]);
  expect(reply.headers.getSetCookie()).toEqual([]);
  expect(await reply.json()).toEqual({ json: { theme: "dark" } });
  const upstream = seen[0];
  expect([upstream?.url, upstream?.method, upstream?.body]).toEqual([
    `${apiOrigin}/private/rpc/account/preferences/update`,
    "POST",
    payload,
  ]);
  expect(upstream?.headers.get("authorization")).toBe("Bearer session-token");
  expect(upstream?.headers.get("accept-language")).toBe("ar, en-US;q=0.8");
  expect(upstream?.headers.get("x-request-id")).toBe("req-rpc-1");
  expect([
    upstream?.headers.get("cookie"),
    upstream?.headers.get("origin"),
    upstream?.headers.get("sec-fetch-site"),
  ]).toEqual([null, null, null]);
});

test("passes through upstream error statuses and maps timeouts and network failures", async () => {
  fetchHarness.respondWith(() => Response.json(privateAccessErrors.unauthorized, { status: 401 }));
  fetchHarness.install();
  const unauthorized = await forwardPrivateRpc(target, rpcRequest());
  expect([unauthorized.status, await unauthorized.json()]).toEqual([401, privateAccessErrors.unauthorized]);
  fetchHarness.respondWith(() => Promise.reject(new TypeError("offline")));
  expect((await forwardPrivateRpc(target, rpcRequest())).status).toBe(502);
  fetchHarness.respondWith(
    (input) =>
      new Promise<Response>((_resolve, reject) => {
        if (input instanceof Request)
          input.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      }),
  );
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  const pending = forwardPrivateRpc(target, rpcRequest());
  await vi.advanceTimersByTimeAsync(target.deadlineMs);
  expect((await pending).status).toBe(504);
});
