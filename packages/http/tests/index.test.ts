import { afterEach, expect, test } from "vitest";
import { z } from "zod";
import { createLocalHttpServerHarness } from "../../../tests/fakes/local-http-server.ts";
import { safeFetch, type HttpBudget } from "../index.ts";

const budget: HttpBudget = { deadlineMs: 8_000, maxAttempts: 5, baseBackoffMs: 100, maxBackoffMs: 2_000 };
const write = {
  ...budget,
  method: "POST",
  json: { name: "Deck" },
  schema: z.object({ ok: z.boolean() }),
} as const;

const server = createLocalHttpServerHarness();
afterEach(() => server.close());

test("parses validated JSON and empty 204 responses", async () => {
  const base = await server.start((req, res) => {
    if (req.url === "/item") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ id: "deck-1", count: 3 }));
      return;
    }
    res.writeHead(204);
    res.end();
  });
  const json = await safeFetch(`${base}/item`, {
    ...budget,
    schema: z.object({ id: z.string(), count: z.number().int() }),
  });
  expect(json.isOk() ? json.value : undefined).toEqual({ id: "deck-1", count: 3 });
  const empty = await safeFetch(`${base}/empty`, {
    ...budget,
    empty: true,
  });
  expect(empty.isOk()).toBe(true);
});

test("rejects invalid JSON and schema mismatch without leaking raw bodies", async () => {
  const base = await server.start((req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(req.url === "/bad-json" ? "secret-raw-body" : JSON.stringify({ secret: "raw-leak" }));
  });
  const bad = await safeFetch(`${base}/bad-json`, {
    ...budget,
    schema: z.object({ id: z.string() }),
  });
  expect(bad.isErr() ? bad.error.code : undefined).toBe("INVALID_RESPONSE");
  expect(JSON.stringify(bad)).not.toContain("secret-raw-body");
  const mismatch = await safeFetch(`${base}/mismatch`, {
    ...budget,
    schema: z.object({ id: z.string() }),
  });
  expect(mismatch.isErr() ? mismatch.error.code : undefined).toBe("INVALID_RESPONSE");
  expect(JSON.stringify(mismatch)).not.toContain("raw-leak");
});

test("does not retry permanent 404 failures and preserves HTTP status", async () => {
  let calls = 0;
  const base = await server.start((_req, res) => {
    calls += 1;
    res.writeHead(404);
    res.end("secret-not-found-body");
  });
  const failed = await safeFetch(`${base}/missing`, {
    ...budget,
    schema: z.object({ id: z.string() }),
  });
  expect(calls).toBe(1);
  expect(failed.isErr() && failed.error._tag === "UpstreamFailure" ? failed.error.status : undefined).toBe(404);
  expect(JSON.stringify(failed)).not.toContain("secret-not-found-body");
});

test("retries transient GET up to 5 attempts, respects Retry-After, and never replays writes", async () => {
  let getCalls = 0;
  let postCalls = 0;
  const delays: number[] = [];
  let clock = 0;
  const base = await server.start((req, res) => {
    if (req.method === "POST") {
      postCalls += 1;
      res.writeHead(503);
      res.end("temp");
      return;
    }
    getCalls += 1;
    res.writeHead(
      getCalls < 3 ? 429 : 200,
      getCalls < 3 ? { "retry-after": "1" } : { "content-type": "application/json" },
    );
    res.end(getCalls < 3 ? "slow" : JSON.stringify({ ok: true }));
  });
  const recovered = await safeFetch(`${base}/data`, {
    ...budget,
    schema: z.object({ ok: z.boolean() }),
    now: () => clock,
    random: () => 0,
    sleep: (ms) => {
      delays.push(ms);
      clock += ms;
      return Promise.resolve();
    },
  });
  expect(recovered.isOk()).toBe(true);
  expect(getCalls).toBe(3);
  expect(delays).toEqual([1000, 1000]);
  await safeFetch(`${base}/write`, write);
  expect(postCalls).toBe(1);
});

test("handles cancellation, timeout and connection failure", async () => {
  const base = await server.start((_req, res) => {
    setTimeout(() => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    }, 250);
  });
  const controller = new AbortController();
  controller.abort();
  const cancelled = await safeFetch(`${base}/slow`, {
    ...budget,
    schema: z.object({ ok: z.boolean() }),
    signal: controller.signal,
  });
  expect(cancelled.isErr() ? cancelled.error.code : undefined).toBe("CANCELLED");
  const timedOut = await safeFetch(`${base}/slow`, {
    ...budget,
    schema: z.object({ ok: z.boolean() }),
    deadlineMs: 40,
  });
  expect(timedOut.isErr() ? timedOut.error.code : undefined).toBe("TIMEOUT");
  const refused = await safeFetch("http://127.0.0.1:1/x", {
    ...budget,
    schema: z.object({ ok: z.boolean() }),
    maxAttempts: 1,
  });
  expect(refused.isErr() ? refused.error.code : undefined).toBe("CONNECTION_FAILED");
});

test("enforces deadline while reading a stalled response body", async () => {
  const base = await server.start((_req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.write('{"ok":');
  });
  const timedOut = await safeFetch(`${base}/stall`, {
    ...budget,
    schema: z.object({ ok: z.boolean() }),
    deadlineMs: 60,
    maxAttempts: 1,
  });
  expect(timedOut.isErr() ? timedOut.error.code : undefined).toBe("TIMEOUT");
});
