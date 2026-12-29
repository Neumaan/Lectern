import { workspaceSessionCookie } from "@acme/auth";
import { afterEach, expect, test, vi } from "vitest";
import { createFetchHarness } from "../../tests/fakes/fetch-harness.ts";
import { createLocalHttpServerHarness } from "../../tests/fakes/local-http-server.ts";
import {
  defaultGuardLimits,
  requestPath,
  signedInCookie,
  startAccessGuard,
  visitHttp,
  type HttpReply,
} from "./tests/server-helpers.ts";

const fetchHarness = createFetchHarness();
const server = createLocalHttpServerHarness();
const signedIn = { cookie: signedInCookie, accept: "text/html" };

afterEach(async () => {
  vi.useRealTimers();
  fetchHarness.reset();
  fetchHarness.restore();
  await server.close();
});

async function answeredAtDeadline(deadlineMs: number, send: (origin: string) => Promise<HttpReply>) {
  const calls: string[] = [];
  fetchHarness.respondWith(
    (input) =>
      new Promise<Response>((_resolve, reject) => {
        calls.push(requestPath(input));
        if (input instanceof Request)
          input.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      }),
  );
  fetchHarness.install();
  const { origin } = await startAccessGuard(server);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  let reply: HttpReply | undefined;
  const pending = (async () => {
    reply = await send(origin);
  })();
  while (calls.length === 0) await new Promise<void>((resolve) => setImmediate(resolve));
  await vi.advanceTimersByTimeAsync(deadlineMs - 1);
  expect(reply).toBeUndefined();
  await vi.advanceTimersByTimeAsync(1);
  vi.useRealTimers();
  await pending;
  return { reply, calls };
}

test("session check and exchange give up at their configured deadlines", async () => {
  const checked = await answeredAtDeadline(defaultGuardLimits.checkDeadlineMs, (o) =>
    visitHttp(`${o}/app`, { headers: signedIn }),
  );
  expect(checked.reply).toMatchObject({ status: 302, location: "/sign-in" });
  expect(checked.calls).toEqual(["/private/session"]);

  const exchanged = await answeredAtDeadline(defaultGuardLimits.exchangeDeadlineMs, (o) =>
    visitHttp(`${o}/sign-in/session`, {
      method: "POST",
      headers: { origin: o, authorization: "Bearer browser-session", "sec-fetch-site": "same-origin" },
    }),
  );
  expect([exchanged.reply?.status, exchanged.calls]).toEqual([503, ["/private/session/exchange"]]);
});

function stubProxyEcho(paths: string[]) {
  fetchHarness.respondWith((input, init) => {
    const path = requestPath(new Request(input, init).url);
    paths.push(path);
    return path === "/private/session/exchange"
      ? Response.json({ token: "granted-token", maxAgeSeconds: 600 })
      : Response.json({ ok: true });
  });
  fetchHarness.install();
}

test("forwards Set-Cookie headers on hand-off", async () => {
  const seen: string[] = [];
  stubProxyEcho(seen);
  const { origin } = await startAccessGuard(server);
  const handOff = await visitHttp(`${origin}/sign-in/session`, {
    method: "POST",
    headers: {
      origin,
      authorization: "Bearer browser-session",
      "sec-fetch-site": "same-origin",
      cookie: "__session=b",
    },
  });
  expect([handOff.status, handOff.headers["cache-control"]]).toEqual([204, "no-store"]);
  expect(handOff.headers["set-cookie"]).toEqual([
    `${workspaceSessionCookie}=granted-token; Path=/; HttpOnly; SameSite=Lax; Max-Age=600`,
    "__session=; Path=/; Max-Age=0",
  ]);
  expect(seen).toEqual(["/private/session/exchange"]);
});

test("enforces origin and the configured body limit on private RPC and staff POST routes", async () => {
  const seen: string[] = [];
  stubProxyEcho(seen);
  const { origin } = await startAccessGuard(server);
  const headers = {
    origin,
    "sec-fetch-site": "same-origin",
    cookie: signedInCookie,
    "content-type": "application/json",
  };
  const rpcBody = JSON.stringify({ json: { theme: "dark" } });
  const preferencesPath = "/private/rpc/account/preferences/update";
  const post = (path: string, body: string, requestHeaders = headers) =>
    visitHttp(`${origin}${path}`, { method: "POST", headers: requestHeaders, body });
  const oversized = "a".repeat(defaultGuardLimits.maxRequestBytes + 1);
  expect((await post(preferencesPath, rpcBody)).status).toBe(200);
  expect((await post(preferencesPath, rpcBody, { ...headers, "sec-fetch-site": "cross-site" })).status).toBe(401);
  expect((await post(preferencesPath, oversized)).status).toBe(413);
  expect((await post("/internal/config/review", rpcBody)).status).toBe(200);
  expect((await post("/internal/config/publish", oversized)).status).toBe(413);
  expect(seen).toEqual(["/private/rpc/account/preferences/update", "/internal/config/review"]);
});
