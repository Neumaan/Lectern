import { afterEach, expect, test } from "vitest";
import { z } from "zod";
import { createLocalHttpServerHarness, readRequestBody } from "../../../../tests/fakes/local-http-server.ts";
import { safeFetch, type HttpBudget } from "../../index.ts";

const budget: HttpBudget = { deadlineMs: 8_000, maxAttempts: 5, baseBackoffMs: 100, maxBackoffMs: 2_000 };

const server = createLocalHttpServerHarness();
afterEach(() => server.close());

test("rejects JSON 204 and non-204 empty responses with exact status codes", async () => {
  const base = await server.start((_req, res) => {
    res.writeHead(204);
    res.end();
  });
  const json204 = await safeFetch(`${base}/empty`, {
    ...budget,
    schema: z.object({ ok: z.boolean() }),
  });
  const empty204 = await safeFetch(`${base}/empty`, {
    ...budget,
    empty: true,
  });
  expect(json204.isErr() && json204.error._tag === "InvalidResponseFailure" ? json204.error.status : -1).toBe(204);
  expect(json204.isErr() ? json204.error.code : undefined).toBe("INVALID_RESPONSE");
  expect(empty204.isOk()).toBe(true);

  const bad = await server.start((_req, res) => {
    res.writeHead(201, { "content-type": "application/json" });
    res.end('{"ok":true}');
  });
  const empty201 = await safeFetch(`${bad}/created`, {
    ...budget,
    empty: true,
  });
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
    ...budget,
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
  const failed = await safeFetch(`${base}/down`, {
    ...budget,
    schema: z.object({ ok: z.boolean() }),
    maxAttempts: 1,
  });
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
  const failed = await safeFetch(`${base}/bad`, {
    ...budget,
    schema: z.object({ ok: z.boolean() }),
  });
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
  const failed = await safeFetch(`${base}/busy`, {
    ...budget,
    schema: z.object({ ok: z.boolean() }),
    maxAttempts: 1,
  });
  const error = failed.isErr() && failed.error._tag === "RateLimitedFailure" ? failed.error : undefined;
  expect(calls).toBe(1);
  expect(error?.code).toBe("RATE_LIMITED");
  expect(error?.retryAfterMs).toBe(3_000);
});

test("retries a GET exactly as often as the injected budget allows, with its backoff", async () => {
  let calls = 0;
  let clock = 0;
  const delays: number[] = [];
  const base = await server.start((_req, res) => {
    calls += 1;
    res.writeHead(503);
    res.end("down");
  });
  const exhausted = await safeFetch(`${base}/down`, {
    schema: z.object({ ok: z.boolean() }),
    deadlineMs: 8_000,
    maxAttempts: 7,
    baseBackoffMs: 40,
    maxBackoffMs: 60,
    now: () => clock,
    random: () => 0,
    sleep: (ms) => {
      delays.push(ms);
      clock += ms;
      return Promise.resolve();
    },
  });
  expect(exhausted.isErr() ? exhausted.error.code : undefined).toBe("UPSTREAM_ERROR");
  expect(calls).toBe(7);
  expect(delays).toEqual([20, 30, 30, 30, 30, 30]);
});

test("gives a write one attempt whatever budget it is handed", async () => {
  let calls = 0;
  const base = await server.start((_req, res) => {
    calls += 1;
    res.writeHead(503);
    res.end("down");
  });
  const failed = await safeFetch(`${base}/object`, { ...budget, method: "PUT", raw: true, maxAttempts: 10 });
  expect(failed.isErr() ? failed.error.code : undefined).toBe("UPSTREAM_ERROR");
  expect(calls).toBe(1);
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
  const put = await safeFetch(`${base}/object`, {
    ...budget,
    method: "PUT",
    body: new Uint8Array([1, 2]),
    raw: true,
  });
  const head = await safeFetch(`${base}/object`, {
    ...budget,
    method: "HEAD",
    raw: true,
  });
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

// A missing deadline reached safeFetch as undefined, became NaN and failed every call as CONNECTION_FAILED.
test.each([
  [{ deadlineMs: Number.NaN, maxAttempts: 1 }, ["deadlineMs"]],
  [{ deadlineMs: Number.POSITIVE_INFINITY, maxAttempts: 1 }, ["deadlineMs"]],
  [{ deadlineMs: 0, maxAttempts: 1 }, ["deadlineMs"]],
  [{ deadlineMs: -5, maxAttempts: 1 }, ["deadlineMs"]],
  [{ ...budget, maxAttempts: 0 }, ["maxAttempts"]],
  [{ ...budget, maxAttempts: 1.5 }, ["maxAttempts"]],
] as const)("rejects the budget %o before sending a request", async (callBudget, fields) => {
  let requests = 0;
  const base = await server.start((_req, res) => {
    requests += 1;
    res.writeHead(204).end();
  });
  const result = await safeFetch(`${base}/never`, { ...callBudget, empty: true });
  expect(result.isErr() ? result.error : undefined).toMatchObject({ code: "VALIDATION_ERROR", fields });
  expect(requests).toBe(0);
});

test("observes redirects and error statuses exactly when asked, without following or retrying", async () => {
  let calls = 0;
  const base = await server.start((req, res) => {
    calls += 1;
    if (req.url === "/private") res.writeHead(302, { location: "/sign-in", "x-release-identity": "r1" });
    else res.writeHead(503, { "cache-control": "no-store" });
    res.end("body");
  });
  const redirect = await safeFetch(`${base}/private`, { ...budget, raw: true, observe: true });
  expect(redirect.isOk() ? [redirect.value.status, redirect.value.headers.get("location")] : undefined).toEqual([
    302,
    "/sign-in",
  ]);
  expect(redirect.isOk() ? redirect.value.headers.get("x-release-identity") : undefined).toBe("r1");
  const unavailable = await safeFetch(`${base}/down`, { ...budget, raw: true, observe: true });
  expect(
    unavailable.isOk() ? [unavailable.value.status, unavailable.value.headers.get("cache-control")] : 0,
  ).toEqual([503, "no-store"]);
  expect(calls).toBe(2);
  const once = { raw: true, deadlineMs: budget.deadlineMs, maxAttempts: 1 } as const;
  const followed = await safeFetch(`${base}/down`, once);
  expect(followed.isErr() && followed.error._tag === "UpstreamFailure" ? followed.error.status : -1).toBe(503);
  const credentialed = await safeFetch(`${base}/private`, { ...once, includeCredentials: true });
  expect(credentialed.isErr() && credentialed.error.code).toBe("CONNECTION_FAILED");
  expect(calls).toBe(4);
});
