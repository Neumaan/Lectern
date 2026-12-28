import { afterEach, beforeEach, expect, test } from "vitest";
import { createUpstashRedisFake } from "./upstash-redis.ts";

let serverNow = 1_000_000;
let fake = createUpstashRedisFake({ token: "fixture-token", clock: () => serverNow });
beforeEach(() => {
  fake = createUpstashRedisFake({ token: "fixture-token", clock: () => serverNow });
});
afterEach(() => fake.close());

const script = "redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[1] - ARGV[2])";

async function send(origin: string, command: unknown, token = "fixture-token", signal?: AbortSignal) {
  const response = await fetch(origin, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify(command),
    signal: signal ?? null,
  });
  const body: unknown = await response.json();
  return { status: response.status, body };
}

const evalAt = (now: number, key = "limit:subject") => ["EVAL", script, "1", key, String(now), "1000", "2"];

test("counts hits in a sliding window and expires the key on its own clock", async () => {
  const origin = await fake.start();
  const results = async (...times: number[]) => {
    const replies = [];
    for (const time of times) replies.push((await send(origin, evalAt(time))).body);
    return replies;
  };
  expect(await results(5_000, 5_400, 5_999, 6_000, 6_100)).toEqual(
    [
      [1, 0],
      [1, 0],
      [0, 1],
      [1, 0],
      [0, 300],
    ].map((result) => ({ result })),
  );
  expect((await send(origin, evalAt(6_100, "limit:other"))).body).toEqual({ result: [1, 0] });
  serverNow += 1_000;
  expect(await results(6_100)).toEqual([{ result: [1, 0] }]);
  expect(fake.commands).toHaveLength(7);
});

test("refuses a wrong token and unsupported commands, and fails or stalls while unavailable", async () => {
  const origin = await fake.start();
  expect(await send(origin, evalAt(5_000), "wrong")).toEqual({ status: 401, body: { error: "Unauthorized" } });
  const unsupported = { status: 400, body: { error: "ERR unsupported command" } };
  expect(await send(origin, ["GET", "limit:subject"])).toEqual(unsupported);
  expect(await send(origin, ["EVAL", script, "1", "k", "1", "2"])).toEqual(unsupported);
  expect((await send(origin, { command: "EVAL" })).body).toEqual({ error: "ERR failed to parse command" });
  fake.commands.length = 0;
  fake.setAvailability("failing");
  expect(await send(origin, evalAt(5_000))).toEqual({ status: 503, body: { error: "Service Unavailable" } });
  fake.setAvailability("stalled");
  await expect(send(origin, evalAt(5_000), "fixture-token", AbortSignal.timeout(50))).rejects.toThrow();
  expect(fake.commands).toEqual([]);
});
