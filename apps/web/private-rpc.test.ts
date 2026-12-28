import { privateAccessErrors } from "@acme/api-contract";
import { workspaceSessionCookie } from "@acme/auth";
import { afterEach, expect, test, vi } from "vitest";
import { createFetchHarness } from "../../tests/fakes/fetch-harness.ts";
import { forwardPrivateRpc, isPrivateRpcPath } from "./private-rpc.ts";

const apiOrigin = "http://127.0.0.1:3999";
const workspace = "http://workspace.localhost:5173";
const target = { apiOrigin, deadlineMs: 400 };
const fetchHarness = createFetchHarness();

afterEach(() => {
  vi.useRealTimers();
  fetchHarness.reset();
  fetchHarness.restore();
});

const sameOriginHeaders = {
  origin: workspace,
  "sec-fetch-site": "same-origin",
  cookie: `${workspaceSessionCookie}=session-token; app_theme=dark`,
  "content-type": "application/json",
  accept: "application/json",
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

test("matches only private RPC paths", () => {
  expect(isPrivateRpcPath("/private/rpc")).toBe(true);
  expect(isPrivateRpcPath("/private/rpc/account/preferences/get")).toBe(true);
  expect(isPrivateRpcPath("/private/rpc-other")).toBe(false);
  expect(isPrivateRpcPath("/private/session")).toBe(false);
});

test("accepts only POST for private RPC forwarding", async () => {
  fetchHarness.install();
  const reply = await forwardPrivateRpc(target, rpcRequest(undefined, { method: "GET" }));
  expect(reply.status).toBe(405);
  expect(reply.headers.get("allow")).toBe("POST");
  expect(fetchHarness.callCount).toBe(0);
});

test("refuses cross-site, missing-origin, and sessionless requests with 401 without reaching any procedure", async () => {
  fetchHarness.install();
  for (const headers of [
    { ...sameOriginHeaders, "sec-fetch-site": "cross-site" },
    { ...sameOriginHeaders, "sec-fetch-site": "same-site" },
    { ...sameOriginHeaders, origin: "http://elsewhere.localhost:5173" },
    { ...sameOriginHeaders, origin: "not a url" },
    { "sec-fetch-site": "same-origin", cookie: `${workspaceSessionCookie}=session-token` },
    { origin: workspace, "sec-fetch-site": "same-origin" },
    { origin: workspace, "sec-fetch-site": "same-origin", cookie: "app_theme=dark" },
  ]) {
    const reply = await forwardPrivateRpc(target, rpcRequest(undefined, { headers }));
    expect(reply.status, JSON.stringify(headers)).toBe(401);
    expect(await reply.json()).toEqual(privateAccessErrors.unauthorized);
  }
  expect(fetchHarness.callCount).toBe(0);
});

test("rejects traversal and encoded paths outside the private RPC prefix", async () => {
  fetchHarness.install();
  for (const path of ["/private/rpc", "/private/rpc/../session", "/private/rpc/%2e%2e/session"]) {
    const reply = await forwardPrivateRpc(target, rpcRequest(path));
    expect(reply.status, path).toBe(404);
    expect(await reply.json()).toEqual(privateAccessErrors.unavailable);
  }
  expect(fetchHarness.callCount).toBe(0);
});

test("forwards body and bearer token while stripping browser origin and cookies", async () => {
  const seen: { url: string; method: string; headers: Headers; body: string }[] = [];
  fetchHarness.respondWith(async (input, init) => {
    const request = new Request(input, init);
    seen.push({
      url: request.url,
      method: request.method,
      headers: request.headers,
      body: await request.text(),
    });
    return new Response(JSON.stringify({ json: { theme: "dark" } }), {
      status: 200,
      headers: {
        "content-type": "application/json",
        "retry-after": "12",
        "set-cookie": `${workspaceSessionCookie}=should-not-leak`,
      },
    });
  });
  fetchHarness.install();

  const reply = await forwardPrivateRpc(
    target,
    rpcRequest("/private/rpc/account/preferences/update", { body: JSON.stringify({ json: { theme: "dark" } }) }),
  );
  expect(reply.status).toBe(200);
  expect(await reply.json()).toEqual({ json: { theme: "dark" } });
  expect(reply.headers.get("content-type")).toBe("application/json");
  expect(reply.headers.get("retry-after")).toBe("12");
  expect(reply.headers.getSetCookie()).toEqual([]);

  expect(seen).toHaveLength(1);
  const upstream = seen[0];
  expect(upstream?.url).toBe(`${apiOrigin}/private/rpc/account/preferences/update`);
  expect(upstream?.method).toBe("POST");
  expect(upstream?.headers.get("authorization")).toBe("Bearer session-token");
  expect(upstream?.headers.get("content-type")).toBe("application/json");
  expect(upstream?.headers.get("accept")).toBe("application/json");
  expect(upstream?.headers.get("cookie")).toBeNull();
  expect(upstream?.headers.get("origin")).toBeNull();
  expect(upstream?.headers.get("sec-fetch-site")).toBeNull();
  expect(upstream?.body).toBe('{"json":{"theme":"dark"}}');
});

test("passes through upstream error statuses and maps timeouts and network failures", async () => {
  fetchHarness.respondWith(() => Response.json(privateAccessErrors.unauthorized, { status: 401 }));
  fetchHarness.install();
  const unauthorized = await forwardPrivateRpc(target, rpcRequest());
  expect(unauthorized.status).toBe(401);
  expect(await unauthorized.json()).toEqual(privateAccessErrors.unauthorized);

  fetchHarness.respondWith(() => Promise.reject(new TypeError("offline")));
  const unavailable = await forwardPrivateRpc(target, rpcRequest());
  expect(unavailable.status).toBe(502);

  fetchHarness.respondWith(
    (input) =>
      new Promise<Response>((_resolve, reject) => {
        if (input instanceof Request) {
          input.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        }
      }),
  );
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  const timedOutPromise = forwardPrivateRpc(target, rpcRequest());
  await vi.advanceTimersByTimeAsync(target.deadlineMs);
  const timedOut = await timedOutPromise;
  expect(timedOut.status).toBe(504);
});
