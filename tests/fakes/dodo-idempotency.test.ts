import { expect, test } from "vitest";
import { createIdempotencyKeys, refuse } from "./dodo-idempotency.ts";

const hour = 3_600_000;

test("runs a keyed request once in 24 hours and repeats its first answer", async () => {
  let now = 0;
  let runs = 0;
  const once = createIdempotencyKeys(() => now);
  const run = () => Promise.resolve({ status: 200, body: { run: (runs += 1) } });
  expect(await once("key", "a", run)).toEqual({ status: 200, body: { run: 1 } });
  now = 24 * hour - 1;
  const replayed = { status: 200, body: { run: 1 }, headers: { "idempotent-replayed": "true" } };
  expect(await once("key", "a", run)).toEqual(replayed);
  expect(await once("key", "b", run)).toEqual(refuse(422, "IDEMPOTENCY_KEY_REUSED"));
  now = 24 * hour;
  expect(await once("key", "a", run)).toEqual({ status: 200, body: { run: 2 } });
  expect(await once(undefined, "a", run)).toEqual({ status: 200, body: { run: 3 } });
  expect(await once("", "a", run)).toMatchObject({ status: 400 });
});

test("reports a running request, and forgets a key after 429 or 503 but not after 500", async () => {
  const once = createIdempotencyKeys(() => 0);
  const { promise, resolve } = Promise.withResolvers<{ status: number; body: object }>();
  const first = once("slow", "a", () => promise);
  const run = () => Promise.resolve({ status: 200, body: {} });
  expect(await once("slow", "a", run)).toEqual(refuse(409, "IDEMPOTENCY_KEY_IN_PROGRESS"));
  resolve({ status: 200, body: { done: true } });
  expect(await first).toEqual({ status: 200, body: { done: true } });
  for (const [status, next] of [
    [429, 200],
    [503, 200],
    [500, 500],
  ] as const) {
    const key = `after-${status}`;
    await once(key, "a", () => Promise.resolve(refuse(status, "UNKNOWN_ERROR")));
    expect(await once(key, "a", run)).toMatchObject({ status: next });
  }
});
