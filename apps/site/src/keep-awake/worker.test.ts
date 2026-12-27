import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { afterEach, expect, test } from "vitest";
import { defaultLimits, defaultProviders, parseLimitsEnv, parseProvidersEnv } from "@acme/config";
import { createLocalHttpServerHarness } from "../../../../tests/fakes/local-http-server.ts";
import keepAwake, { createKeepAwakeWorker } from "./worker.ts";

const server = createLocalHttpServerHarness();
const schedule = { cron: "*/5 * * * *", scheduledTime: 0 };
const local = { APP_ENVIRONMENT: "local" };
const secretBody = "fixture-body-that-must-not-be-logged";

type Seen = { method: string | undefined; url: string | undefined; authorization: string | undefined };

async function startApi(respond: (res: ServerResponse) => void) {
  const seen: Seen[] = [];
  const origin = await server.start((req: IncomingMessage, res: ServerResponse) => {
    seen.push({ method: req.method, url: req.url, authorization: req.headers.authorization });
    respond(res);
  });
  return { origin, seen };
}

/** The generated deploy config is JSONC whose only comments are whole `//` lines. */
function readShippedConfig(): unknown {
  const text = readFileSync(new URL("wrangler.jsonc", import.meta.url), "utf8");
  return JSON.parse(text.replace(/^\/\/.*\n/gmu, "").replace(/,(\s*[}\]])/gu, "$1"));
}

function stringVars(config: unknown): Record<string, string> {
  if (typeof config !== "object" || config === null || !("vars" in config)) return {};
  const { vars } = config;
  if (typeof vars !== "object" || vars === null) return {};
  return Object.fromEntries(
    Object.entries(vars).flatMap(([name, value]) => (typeof value === "string" ? [[name, value]] : [])),
  );
}

function steppingClock(...times: number[]) {
  return () => times.shift() ?? Number.NaN;
}

afterEach(async () => {
  await server.close();
});

test("each run sends one unauthenticated GET to liveness and never to readiness", async () => {
  const api = await startApi((res) =>
    res.writeHead(200, { "content-type": "application/json" }).end('{"status":"ok"}'),
  );
  const env = { KEEP_AWAKE_TARGET_ORIGIN: api.origin, KEEP_AWAKE_DEADLINE_MS: "2000", ...local };

  await expect(keepAwake.scheduled(schedule, env)).resolves.toBeUndefined();

  expect(api.seen).toEqual([{ method: "GET", url: "/healthz", authorization: undefined }]);
});

test("a failed liveness response reports only its category, status class and duration", async () => {
  const api = await startApi((res) => res.writeHead(503).end(secretBody));
  const env = { KEEP_AWAKE_TARGET_ORIGIN: api.origin, KEEP_AWAKE_DEADLINE_MS: "2000", ...local };
  const worker = createKeepAwakeWorker({ now: steppingClock(1_000, 1_240) });

  await expect(worker.scheduled(schedule, env)).rejects.toThrow(
    /^Keep-awake ping failed: upstream_error 5xx after 240 ms\.$/u,
  );
  expect(api.seen).toHaveLength(1);
});

test("a stalled API is abandoned at the configured timeout without a retry", async () => {
  const api = await startApi(() => undefined);
  const env = { KEEP_AWAKE_TARGET_ORIGIN: api.origin, KEEP_AWAKE_DEADLINE_MS: "100", ...local };
  const worker = createKeepAwakeWorker({ now: steppingClock(5_000, 5_100) });

  await expect(worker.scheduled(schedule, env)).rejects.toThrow(
    /^Keep-awake ping failed: timeout after 100 ms\.$/u,
  );
  expect(api.seen).toHaveLength(1);
});

test("an unreachable API reports a connection failure without its address", async () => {
  const api = await startApi((res) => res.end());
  await server.close();
  const env = { KEEP_AWAKE_TARGET_ORIGIN: api.origin, KEEP_AWAKE_DEADLINE_MS: "2000", ...local };
  const worker = createKeepAwakeWorker({ now: steppingClock(0, 7) });

  await expect(worker.scheduled(schedule, env)).rejects.toThrow(
    /^Keep-awake ping failed: connection_failed after 7 ms\.$/u,
  );
});

test("invalid configuration is refused before any request", async () => {
  const api = await startApi((res) => res.end());
  const env = {
    KEEP_AWAKE_TARGET_ORIGIN: `${api.origin}/?token=fixture-token`,
    KEEP_AWAKE_DEADLINE_MS: "2000",
    ...local,
  };

  await expect(keepAwake.scheduled(schedule, env)).rejects.toThrow(
    /^Invalid KEEP_AWAKE_TARGET_ORIGIN\. Supply an HTTP or HTTPS URL without credentials, query or fragment\.$/u,
  );
  await expect(
    keepAwake.scheduled(schedule, { ...env, KEEP_AWAKE_TARGET_ORIGIN: api.origin, KEEP_AWAKE_MAX_ATTEMPTS: "3" }),
  ).rejects.toThrow("Invalid KEEP_AWAKE_MAX_ATTEMPTS. Supply an integer from 1 to 1.");
  await expect(
    keepAwake.scheduled({ cron: "0 * * * *", scheduledTime: 0 }, { ...env, KEEP_AWAKE_TARGET_ORIGIN: api.origin }),
  ).rejects.toThrow("Unsupported keep-awake schedule.");
  expect(api.seen).toEqual([]);
});

test("the shipped vars are hosted overrides that match the config defaults", () => {
  const { APP_ENVIRONMENT, ...overrides } = stringVars(readShippedConfig());
  expect(APP_ENVIRONMENT).toBe("staging");
  expect(Object.keys(overrides).sort()).toEqual([
    "KEEP_AWAKE_DEADLINE_MS",
    "RENDER_IDLE_SUSPEND_MINUTES",
    "RENDER_MONTHLY_INSTANCE_HOURS",
  ]);
  expect(parseProvidersEnv(overrides)).toEqual(defaultProviders);
  expect(parseLimitsEnv(overrides)).toEqual(defaultLimits);
});

test("the shipped Cron Trigger runs every five minutes and its settings fit the Render budget", async () => {
  const shipped = readShippedConfig();
  expect(shipped).toMatchObject({ main: "worker.ts", triggers: { crons: ["*/5 * * * *"] } });
  const vars = stringVars(shipped);
  const api = await startApi((res) => res.writeHead(200).end());

  await expect(keepAwake.scheduled(schedule, { ...vars, KEEP_AWAKE_TARGET_ORIGIN: api.origin })).rejects.toThrow(
    "Invalid KEEP_AWAKE_TARGET_ORIGIN. Supply an HTTPS URL without credentials, query or fragment.",
  );
  await expect(
    keepAwake.scheduled(schedule, { ...vars, ...local, KEEP_AWAKE_TARGET_ORIGIN: api.origin }),
  ).resolves.toBeUndefined();
  expect(api.seen).toHaveLength(1);
});

test("a schedule that lets the API sleep still pings but reports the budget miss", async () => {
  const api = await startApi((res) => res.writeHead(200).end());
  const env = { KEEP_AWAKE_TARGET_ORIGIN: api.origin, KEEP_AWAKE_DEADLINE_MS: "2000", ...local };

  await expect(keepAwake.scheduled({ cron: "*/20 * * * *", scheduledTime: 0 }, env)).rejects.toThrow(
    "Keep-awake schedule does not fit the Render budget: every 20 min against a 15 min idle suspension, 744 of 750 hours.",
  );
  expect(api.seen).toHaveLength(1);
});
