import { spawnSync } from "node:child_process";
import { Writable } from "node:stream";
import { INTERNAL_ERROR_MESSAGE, VALIDATION_ERROR_MESSAGE } from "@acme/api-contract";
import { createLogger } from "@acme/logger";
import { os } from "@orpc/server";
import { afterEach, beforeEach, expect, test } from "vitest";
import { z } from "zod";
import { createApi, portSchema, start, type Api } from "./index.ts";

const previousExitCode = process.exitCode;

beforeEach(() => {
  process.exitCode = undefined;
});

afterEach(() => {
  process.exitCode = previousExitCode;
});

function fakeApi(options: { failListen?: unknown; failClose?: boolean } = {}) {
  const calls = {
    listen: [] as { host: string; port: number }[],
    close: 0,
    errors: [] as string[],
  };
  const api: Api = {
    listen(input) {
      calls.listen.push(input);
      if (options.failListen !== undefined) {
        return new Promise((_resolve, reject) => {
          reject(options.failListen);
        });
      }
      return Promise.resolve();
    },
    close() {
      calls.close += 1;
      if (options.failClose) return Promise.reject(new Error("close failed"));
      return Promise.resolve();
    },
    log: {
      error(message) {
        calls.errors.push(message);
      },
    },
  };
  return { api, calls };
}

function fakeSignals() {
  const listeners = new Map<string, () => void>();
  return {
    host: {
      once(event: "SIGINT" | "SIGTERM", listener: () => void) {
        listeners.set(event, listener);
      },
    },
    listeners,
  };
}

test("accepts only decimal whole ports from 1 to 65535", () => {
  expect(portSchema.parse("1")).toBe(1);
  expect(portSchema.parse("3000")).toBe(3000);
  expect(portSchema.parse("00080")).toBe(80);
  expect(portSchema.parse("65535")).toBe(65535);
  for (const invalid of ["", " 80", "80 ", "-1", "0", "65536", "1.5", "1e3", "0x10", "abc", 80]) {
    expect(portSchema.safeParse(invalid).success).toBe(false);
  }
});

test("serves process liveness without external services", async () => {
  const api = createApi();
  try {
    const response = await api.inject({ method: "GET", url: "/healthz" });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toMatch(/^application\/json\b/u);
    expect(response.payload).toBe('{"status":"ok"}');
  } finally {
    await api.close();
  }
});

function captureLogs() {
  const chunks: string[] = [];
  const destination = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(String(chunk));
      callback();
    },
  });
  return { chunks, destination };
}

test("uses the injected logger and suppresses request logging", async () => {
  const { chunks, destination } = captureLogs();
  const logger = createLogger(destination);
  const api = createApi(logger);
  try {
    api.log.info("probe");
    const health = await api.inject({ method: "GET", url: "/healthz" });
    expect(health.statusCode).toBe(200);
    const missing = await api.inject({ method: "GET", url: "/missing" });
    expect(missing.statusCode).toBe(404);
    const output = chunks.join("");
    expect(output).toContain('"msg":"probe"');
    expect(output).not.toContain("incoming request");
    expect(output).not.toContain("request completed");
  } finally {
    await api.close();
  }
});

test("listens on the default loopback stack port and registers shutdown signals", async () => {
  const { api, calls } = fakeApi();
  const signals = fakeSignals();
  await start(api, { APP_PROFILE: "local" }, signals.host);
  expect(calls.listen).toEqual([{ host: "127.0.0.1", port: 3000 }]);
  expect(calls.errors).toEqual([]);
  expect(calls.close).toBe(0);
  expect([...signals.listeners.keys()]).toEqual(["SIGINT", "SIGTERM"]);
  expect(process.exitCode).toBeUndefined();

  signals.listeners.get("SIGINT")?.();
  await Promise.resolve();
  expect(calls.close).toBe(1);
  expect(calls.errors).toEqual([]);
  expect(process.exitCode).toBeUndefined();

  signals.listeners.get("SIGTERM")?.();
  await Promise.resolve();
  expect(calls.close).toBe(1);
});

test.each([
  ["custom port", { APP_PROFILE: "local", PORT: "4567" }, 4567],
  ["lower bound", { APP_PROFILE: "local", PORT: "1" }, 1],
  ["upper bound", { APP_PROFILE: "local", PORT: "65535" }, 65535],
] as const)("uses a valid %s from the environment", async (_label, env, port) => {
  const { api, calls } = fakeApi();
  await start(api, env, fakeSignals().host);
  expect(calls.listen).toEqual([{ host: "127.0.0.1", port }]);
  expect(process.exitCode).toBeUndefined();
});

test.each(["", " 80", "0", "65536", "1.5", "1e3", "abc", "0x10"])(
  "rejects invalid PORT value %j before listening",
  async (value) => {
    const { api, calls } = fakeApi();
    await start(api, { APP_PROFILE: "local", PORT: value }, fakeSignals().host);
    expect(calls.listen).toEqual([]);
    expect(calls.close).toBe(1);
    expect(calls.errors).toEqual(["Invalid PORT. Supply a decimal port from 1 to 65535."]);
    expect(process.exitCode).toBe(1);
  },
);

test("reports a startup Error message, closes the API, and fails the process", async () => {
  const { api, calls } = fakeApi({ failListen: new Error("address already in use") });
  await start(api, { APP_PROFILE: "local" }, fakeSignals().host);
  expect(calls.close).toBe(1);
  expect(calls.errors).toEqual(["address already in use"]);
  expect(process.exitCode).toBe(1);
});

test("falls back to a generic startup failure for non-Error rejections", async () => {
  const { api, calls } = fakeApi({ failListen: "socket failed" });
  await start(api, { APP_PROFILE: "local" }, fakeSignals().host);
  expect(calls.close).toBe(1);
  expect(calls.errors).toEqual(["API startup failed"]);
  expect(process.exitCode).toBe(1);
});

test("logs shutdown failure without rejecting when close fails during startup cleanup", async () => {
  const { api, calls } = fakeApi({
    failListen: new Error("address already in use"),
    failClose: true,
  });
  await start(api, { APP_PROFILE: "local" }, fakeSignals().host);
  expect(calls.close).toBe(1);
  expect(calls.errors).toEqual(["address already in use", "API shutdown failed"]);
  expect(process.exitCode).toBe(1);
});

test("reports a shutdown close failure", async () => {
  const { api, calls } = fakeApi({ failClose: true });
  const signals = fakeSignals();
  await start(api, { APP_PROFILE: "local" }, signals.host);
  signals.listeners.get("SIGINT")?.();
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
  expect(calls.close).toBe(1);
  expect(calls.errors).toEqual(["API shutdown failed"]);
  expect(process.exitCode).toBe(1);
});

test("the executable fails fast on an invalid PORT", () => {
  const result = spawnSync(process.execPath, ["apps/api/src/index.ts"], {
    encoding: "utf8",
    env: { PORT: "not-a-port" },
    timeout: 15_000,
  });
  if (result.error) throw result.error;
  expect(result.status).toBe(1);
  expect(result.stdout).toContain("Invalid PORT. Supply a decimal port from 1 to 65535.");
});

function createProbeRouter() {
  return {
    probe: {
      validate: os.input(z.object({ profile: z.object({ email: z.email() }) })).handler(({ input }) => input),
      explode: os.handler(() => {
        throw new Error("internal-secret-db-password");
      }),
    },
  };
}

test("correlates request IDs and strips sensitive details on validation errors", async () => {
  const { chunks, destination } = captureLogs();
  const api = createApi(createLogger(destination), { extraRouter: createProbeRouter() });
  try {
    const invalid = await api.inject({
      method: "POST",
      url: "/rpc/probe/validate",
      headers: { "content-type": "application/json", "x-request-id": "req-val-1" },
      payload: JSON.stringify({ json: { profile: { email: "secret-bad-email" } } }),
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.payload).not.toContain("secret-bad-email");
    expect(JSON.parse(invalid.payload)).toMatchObject({
      json: {
        code: "BAD_REQUEST",
        status: 400,
        message: VALIDATION_ERROR_MESSAGE,
        data: {
          code: "VALIDATION_ERROR",
          message: VALIDATION_ERROR_MESSAGE,
          requestId: "req-val-1",
          issues: [{ path: "profile.email", message: "Check this field and enter a valid value." }],
        },
      },
    });
    expect(chunks.join("")).toContain('"requestId":"req-val-1"');
    expect(chunks.join("")).not.toContain("secret-bad-email");
  } finally {
    await api.close();
  }
});

test("correlates request IDs and strips exception messages on unexpected errors", async () => {
  const { chunks, destination } = captureLogs();
  const api = createApi(createLogger(destination), { extraRouter: createProbeRouter() });
  try {
    const boom = await api.inject({
      method: "POST",
      url: "/rpc/probe/explode",
      headers: { "content-type": "application/json", "x-request-id": "req-boom-1" },
      payload: JSON.stringify({ json: {} }),
    });
    expect(boom.statusCode).toBe(500);
    expect(boom.payload).not.toContain("internal-secret-db-password");
    expect(JSON.parse(boom.payload)).toMatchObject({
      json: {
        code: "INTERNAL_SERVER_ERROR",
        status: 500,
        message: INTERNAL_ERROR_MESSAGE,
        data: { code: "INTERNAL_ERROR", message: INTERNAL_ERROR_MESSAGE, requestId: "req-boom-1" },
      },
    });
    expect(chunks.join("")).toContain('"requestId":"req-boom-1"');
    expect(chunks.join("")).not.toContain("internal-secret-db-password");
  } finally {
    await api.close();
  }
});
