import { afterEach, expect, test } from "vitest";
import { z } from "zod";
import { createLocalHttpServerHarness, readRequestBody } from "../../../../tests/fakes/local-http-server.ts";
import { safeFetch } from "../../index.ts";

const server = createLocalHttpServerHarness();
afterEach(() => server.close());

test("rejects JSON 204 and non-204 empty responses with exact status codes", async () => {
  const base = await server.start((_req, res) => {
    res.writeHead(204);
    res.end();
  });
  const json204 = await safeFetch(`${base}/empty`, { schema: z.object({ ok: z.boolean() }) });
  const empty204 = await safeFetch(`${base}/empty`, { empty: true });
  expect(json204.isErr() && json204.error._tag === "InvalidResponseFailure" ? json204.error.status : -1).toBe(204);
  expect(json204.isErr() ? json204.error.code : undefined).toBe("INVALID_RESPONSE");
  expect(empty204.isOk()).toBe(true);

  const bad = await server.start((_req, res) => {
    res.writeHead(201, { "content-type": "application/json" });
    res.end('{"ok":true}');
  });
  const empty201 = await safeFetch(`${bad}/created`, { empty: true });
  expect(empty201.isErr() && empty201.error._tag === "InvalidResponseFailure" ? empty201.error.status : -1).toBe(
    201,
  );
  expect(empty201.isErr() ? empty201.error.code : undefined).toBe("INVALID_RESPONSE");
});

test("forwards custom headers, JSON bodies and non-normalized methods", async () => {
  let seen = { method: "", token: "", body: "", contentType: "" };
  const base = await server.start((req, res) => {
    void readRequestBody(req).then((body) => {
      const tokenHeader = req.headers["x-token"];
      seen = {
        method: req.method ?? "",
        token: typeof tokenHeader === "string" ? tokenHeader : "",
        body,
        contentType: req.headers["content-type"] ?? "",
      };
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return undefined;
    });
  });
  const result = await safeFetch(`${base}/item`, {
    method: "PATCH",
    headers: { "x-token": "deck-token" },
    json: { name: "Q4" },
    schema: z.object({ ok: z.boolean() }),
  });
  expect(result.isOk() ? result.value : undefined).toEqual({ ok: true });
  expect(seen.method).toBe("PATCH");
  expect(seen.token).toBe("deck-token");
  expect(seen.body).toBe('{"name":"Q4"}');
  expect(seen.contentType).toContain("application/json");
});

test("reports upstream failures with status, retryability and no retry-after key default", async () => {
  const base = await server.start((_req, res) => {
    res.writeHead(503);
    res.end("unavailable");
  });
  const failed = await safeFetch(`${base}/down`, { schema: z.object({ ok: z.boolean() }), maxAttempts: 1 });
  const error = failed.isErr() && failed.error._tag === "UpstreamFailure" ? failed.error : undefined;
  expect(error?.code).toBe("UPSTREAM_ERROR");
  expect(error?.status).toBe(503);
  expect(error?.retryable).toBe(true);
  expect(Object.hasOwn(error ?? {}, "retryAfterMs")).toBe(false);
});

test("does not retry non-transient statuses and reports retryable false", async () => {
  let calls = 0;
  const base = await server.start((_req, res) => {
    calls += 1;
    res.writeHead(400);
    res.end("bad request");
  });
  const failed = await safeFetch(`${base}/bad`, { schema: z.object({ ok: z.boolean() }) });
  const error = failed.isErr() && failed.error._tag === "UpstreamFailure" ? failed.error : undefined;
  expect(calls).toBe(1);
  expect(error?.status).toBe(400);
  expect(error?.retryable).toBe(false);
});

test("returns rate limited failures with parsed retry-after milliseconds", async () => {
  let calls = 0;
  const base = await server.start((_req, res) => {
    calls += 1;
    res.writeHead(429, { "retry-after": "3" });
    res.end("busy");
  });
  const failed = await safeFetch(`${base}/busy`, { schema: z.object({ ok: z.boolean() }), maxAttempts: 1 });
  const error = failed.isErr() && failed.error._tag === "RateLimitedFailure" ? failed.error : undefined;
  expect(calls).toBe(1);
  expect(error?.code).toBe("RATE_LIMITED");
  expect(error?.retryAfterMs).toBe(3_000);
});

test("honors maxAttempts bounds and handles zero attempts", async () => {
  let calls = 0;
  let clock = 0;
  const delays: number[] = [];
  const base = await server.start((_req, res) => {
    calls += 1;
    res.writeHead(503);
    res.end("down");
  });
  const capped = await safeFetch(`${base}/down`, {
    schema: z.object({ ok: z.boolean() }),
    maxAttempts: 10,
    now: () => clock,
    random: () => 0,
    sleep: (ms) => {
      delays.push(ms);
      clock += ms;
      return Promise.resolve();
    },
  });
  expect(capped.isErr() ? capped.error.code : undefined).toBe("UPSTREAM_ERROR");
  expect(calls).toBe(5);
  expect(delays[0]).toBe(50);

  calls = 0;
  const zero = await safeFetch(`${base}/down`, {
    schema: z.object({ ok: z.boolean() }),
    maxAttempts: 0,
    deadlineMs: 1_234,
    now: () => clock,
  });
  expect(zero.isErr() && zero.error._tag === "TimeoutFailure" ? zero.error.deadlineMs : -1).toBe(1_234);
  expect(calls).toBe(0);
});

test("sends binary bodies and returns raw status, headers and bytes for object requests", async () => {
  const seen: { method: string; bytes: number[] }[] = [];
  const base = await server.start((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      seen.push({ method: req.method ?? "", bytes: [...Buffer.concat(chunks)] });
      res.writeHead(200, { "content-length": "3", etag: '"v1"' });
      res.end(req.method === "HEAD" ? undefined : Buffer.from([7, 8, 9]));
    });
  });
  const put = await safeFetch(`${base}/object`, { method: "PUT", body: new Uint8Array([1, 2]), raw: true });
  const head = await safeFetch(`${base}/object`, { method: "HEAD", raw: true });
  expect(put.isOk() ? [put.value.status, [...put.value.bytes]] : undefined).toEqual([200, [7, 8, 9]]);
  expect(head.isOk() ? [head.value.headers.get("etag"), head.value.bytes.byteLength] : undefined).toEqual([
    '"v1"',
    0,
  ]);
  expect(seen).toEqual([
    { method: "PUT", bytes: [1, 2] },
    { method: "HEAD", bytes: [] },
  ]);
});

test("observes redirects and error statuses exactly when asked, without following or retrying", async () => {
  let calls = 0;
  const base = await server.start((req, res) => {
    calls += 1;
    if (req.url === "/private") res.writeHead(302, { location: "/sign-in", "x-release-identity": "r1" });
    else res.writeHead(503, { "cache-control": "no-store" });
    res.end("body");
  });
  const redirect = await safeFetch(`${base}/private`, { raw: true, observe: true });
  expect(redirect.isOk() ? [redirect.value.status, redirect.value.headers.get("location")] : undefined).toEqual([
    302,
    "/sign-in",
  ]);
  expect(redirect.isOk() ? redirect.value.headers.get("x-release-identity") : undefined).toBe("r1");
  const unavailable = await safeFetch(`${base}/down`, { raw: true, observe: true });
  expect(
    unavailable.isOk() ? [unavailable.value.status, unavailable.value.headers.get("cache-control")] : 0,
  ).toEqual([503, "no-store"]);
  expect(calls).toBe(2);
  const followed = await safeFetch(`${base}/down`, { raw: true, maxAttempts: 1 });
  expect(followed.isErr() && followed.error._tag === "UpstreamFailure" ? followed.error.status : -1).toBe(503);
});
