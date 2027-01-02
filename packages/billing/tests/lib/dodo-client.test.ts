import { expect, onTestFinished, test } from "vitest";
import { z } from "zod";
import { startDodo } from "../../../../tests/fakes/dodo.ts";
import { createLocalHttpServerHarness, readRequestBody } from "../../../../tests/fakes/local-http-server.ts";
import { requestDodo, type DodoSettings } from "../../index.ts";

const budget = { deadlineMs: 5000, maxAttempts: 3, baseBackoffMs: 1, maxBackoffMs: 2 };
const session = z.object({ session_id: z.string() });

async function startRecorder(status: number, reply: object) {
  const seen: { call: string; key: unknown; authorization: unknown; body: string }[] = [];
  const server = createLocalHttpServerHarness();
  onTestFinished(() => server.close());
  const apiBaseUrl = await server.start((req, res) => {
    const answer = async () => {
      const { "idempotency-key": key, authorization } = req.headers;
      seen.push({ call: `${req.method} ${req.url}`, key, authorization, body: await readRequestBody(req) });
      res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(reply));
    };
    void answer();
  });
  const failures: unknown[] = [];
  const settings: DodoSettings = {
    ...budget,
    apiBaseUrl,
    apiKey: "key",
    checkoutOrigin: "https://test.checkout.dodopayments.com",
    onFailure: (failure) => failures.push(failure),
  };
  return { seen, failures, settings };
}

test("a change sends its stored key and JSON body, and answers the parsed reply", async () => {
  const { seen, failures, settings } = await startRecorder(200, { session_id: "cks_1" });
  const change = { method: "POST", path: "/checkouts", json: { quantity: 1 }, idempotencyKey: "order-1" } as const;
  expect((await requestDodo(settings, { ...change, schema: session })).unwrap()).toEqual({ session_id: "cks_1" });
  expect(seen).toEqual([
    { call: "POST /checkouts", key: "order-1", authorization: "Bearer key", body: '{"quantity":1}' },
  ]);
  expect(failures).toEqual([]);
});

test("a failed change is sent once, a failed read is retried, and each reports only its code and status", async () => {
  const { seen, failures, settings } = await startRecorder(503, { message: "private detail" });
  const change = { method: "POST", path: "/checkouts", json: {}, idempotencyKey: "order-2" } as const;
  const failure = { code: "UPSTREAM_ERROR", status: 503 };
  expect(await requestDodo(settings, { ...change, schema: session })).toMatchObject({ error: failure });
  expect(seen).toHaveLength(1);
  expect(await requestDodo(settings, { path: "/checkouts/1", schema: session })).toMatchObject({ error: failure });
  expect(seen.slice(1).map(({ call, key }) => [call, key])).toEqual(
    Array.from({ length: 3 }, () => ["GET /checkouts/1", undefined]),
  );
  expect(failures).toEqual([failure, failure]);
});

test("a caller's signal ends a call that Dodo does not answer", async () => {
  const fake = await startDodo();
  onTestFinished(fake.close);
  fake.hold.until = Number.POSITIVE_INFINITY;
  const read = { path: "/products/small", schema: z.object({}), signal: AbortSignal.timeout(50) } as const;
  expect(await requestDodo(fake.options, read)).toMatchObject({ error: { code: "CANCELLED" } });
});
