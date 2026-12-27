import { FORBIDDEN_ORIGIN_MESSAGE, VALIDATION_ERROR_MESSAGE } from "@acme/api-contract";
import { localOrigins } from "@acme/config";
import { localStack } from "@acme/local-stack";
import { request as httpRequest } from "node:http";
import { createServer } from "node:net";
import { afterEach, expect, onTestFinished, test, vi } from "vitest";
import { settingsCredentials, startFakeR2Bucket } from "../../../tests/fakes/r2-bucket-server.ts";
import { createApi, start } from "./index.ts";
import { initializePublicCopy } from "./public-settings-store.ts";
import { loadOutboundBudgets } from "./outbound-budgets.ts";
import { createR2CopyStorage } from "./public-copy-storage.ts";

const created: Array<{ close: () => Promise<unknown> }> = [];

afterEach(async () => {
  await Promise.all(created.splice(0).map((api) => api.close()));
});

function track<T extends { close: () => Promise<unknown> }>(api: T): T {
  created.push(api);
  return api;
}

test("allows matching CORS origins and answers preflight requests", async () => {
  const origin = "http://allowed.example";
  const api = track(createApi(undefined, { workspaceOrigin: origin }));
  const health = await api.inject({ method: "GET", url: "/healthz", headers: { origin } });
  expect(health.statusCode).toBe(200);
  expect(health.headers["access-control-allow-origin"]).toBe(origin);
  expect(health.headers["vary"]).toBe("origin");
  expect(health.headers["access-control-allow-methods"]).toBe("GET, POST, OPTIONS");
  expect(health.headers["access-control-allow-headers"]).toBe("content-type");

  const preflight = await api.inject({
    method: "OPTIONS",
    url: "/rpc/workspace/bootstrap",
    headers: { origin },
  });
  expect(preflight.statusCode).toBe(204);
  expect(preflight.payload).toBe("");
  expect(preflight.headers["access-control-allow-origin"]).toBe(origin);
});

test("rejects cross-origin requests with a sanitized forbidden payload", async () => {
  const api = track(createApi(undefined, { workspaceOrigin: "http://allowed.example" }));
  const response = await api.inject({
    method: "GET",
    url: "/healthz",
    headers: { origin: "http://blocked.example", "x-request-id": "cors-req-1" },
  });
  expect(response.statusCode).toBe(403);
  expect(response.json()).toEqual({
    code: "FORBIDDEN",
    message: FORBIDDEN_ORIGIN_MESSAGE,
    requestId: "cors-req-1",
  });
});

test("serves requests without origin, reports missing RPC routes, and sanitizes parse errors", async () => {
  const api = track(createApi(undefined, { workspaceOrigin: "http://allowed.example" }));
  const health = await api.inject({ method: "GET", url: "/healthz" });
  expect(health.statusCode).toBe(200);
  const missingRpc = await api.inject({ method: "POST", url: "/rpc/unknown/route", payload: "{}" });
  expect(missingRpc.statusCode).toBe(404);
  const malformed = await api.inject({
    method: "GET",
    url: "/rpc/workspace/bootstrap?data=%7B",
    headers: { "x-request-id": "bad-json-1" },
  });
  expect(malformed.statusCode).toBe(400);
  expect(malformed.json()).toEqual({
    json: {
      defined: false,
      code: "BAD_REQUEST",
      status: 400,
      message: VALIDATION_ERROR_MESSAGE,
      data: {
        code: "VALIDATION_ERROR",
        message: VALIDATION_ERROR_MESSAGE,
        requestId: "bad-json-1",
      },
    },
  });
});

test("allows only the local workspace origin that @acme/config owns by default", async () => {
  const api = track(createApi());
  const bootstrap = (origin: string) =>
    api.inject({ method: "GET", url: "/rpc/workspace/bootstrap", headers: { origin } });
  expect((await bootstrap(localOrigins.workspace)).headers["access-control-allow-origin"]).toBe(
    "http://workspace.localhost:5173",
  );
  expect((await bootstrap(`http://${localStack.host}:${localStack.ports.web}`)).statusCode).toBe(403);
});

test("projects default settings through the workspace bootstrap RPC", async () => {
  const api = track(createApi());
  const origin = localOrigins.workspace;
  const response = await api.inject({ method: "GET", url: "/rpc/workspace/bootstrap", headers: { origin } });
  expect(response.statusCode).toBe(200);
  expect(response.headers["access-control-allow-origin"]).toBe(origin);
  expect(response.json()).toEqual({
    json: { appName: "Lectern", artifactTypes: [{ key: "slides", label: "Slides" }] },
  });
});

test("projects injected product settings with available artifacts only", async () => {
  const api = track(
    createApi(undefined, {
      productSettings: {
        appName: "Custom",
        artifactTypes: [
          { key: "decks", label: "Decks", available: true },
          { key: "hidden", label: "Hidden", available: false },
        ],
      },
    }),
  );
  const response = await api.inject({ method: "GET", url: "/rpc/workspace/bootstrap" });
  expect(response.statusCode).toBe(200);
  expect(response.json()).toEqual({
    json: { appName: "Custom", artifactTypes: [{ key: "decks", label: "Decks" }] },
  });
});

async function freeLoopbackPort() {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const address = probe.address();
  const port = typeof address === "object" && address ? address.port : 0;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
}

async function startEnvApi(
  port: number,
  signals: { once(event: "SIGINT" | "SIGTERM", listener: () => void): void },
  extraEnv: NodeJS.ProcessEnv = { APP_PROFILE: "local" },
) {
  const origin = "http://env-origin.example";
  await start(
    undefined,
    {
      ...extraEnv,
      PORT: String(port),
      WORKSPACE_ORIGIN: origin,
      PRODUCT_SETTINGS_JSON: JSON.stringify({
        appName: "EnvApp",
        artifactTypes: [{ key: "env", label: "Env", available: true }],
      }),
    },
    signals,
  );
  return origin;
}

function sendLoopback(
  port: number,
  path: string,
  options: { method: "GET" | "POST"; headers?: Record<string, string>; body?: string },
) {
  return new Promise<{ status: number; allowOrigin: string | undefined; body: string }>((resolve, reject) => {
    const req = httpRequest(
      { host: "127.0.0.1", port, path, method: options.method, headers: options.headers, timeout: 5_000 },
      (res) => {
        let body = "";
        res.on("data", (chunk: Buffer) => {
          body += chunk.toString("utf8");
        });
        res.on("end", () => {
          const header = res.headers["access-control-allow-origin"];
          resolve({
            status: res.statusCode ?? 0,
            allowOrigin: typeof header === "string" ? header : undefined,
            body,
          });
        });
      },
    );
    req.on("error", reject);
    req.on("timeout", () => req.destroy(new Error("request timeout")));
    if (options.body !== undefined) req.write(options.body);
    req.end();
  });
}

function captureSignals() {
  const listeners = new Map<string, () => void>();
  return {
    listeners,
    signals: {
      once(event: "SIGINT" | "SIGTERM", listener: () => void) {
        listeners.set(event, listener);
      },
    },
  };
}

function getBootstrap(port: number, origin: string) {
  return sendLoopback(port, "/rpc/workspace/bootstrap", { method: "GET", headers: { origin } });
}

async function waitForClosed(port: number) {
  await vi.waitFor(
    async () => {
      const outcome = await sendLoopback(port, "/healthz", { method: "GET" })
        .then(() => "open")
        .catch(() => "closed");
      expect(outcome).toBe("closed");
    },
    { timeout: 3_000, interval: 20 },
  );
}

const productionEnv = {
  APP_PROFILE: "production",
  HOST: "127.0.0.1",
  APP_DATABASE_URL: "postgresql://slides_app:unused@127.0.0.1:1/slides_test",
  DB_CONNECT_TIMEOUT_MS: "250",
  DB_IDLE_TIMEOUT_MS: "1000",
  DB_STATEMENT_TIMEOUT_MS: "1000",
  DB_MAX_CONNECTIONS: "1",
};

test("a production-profile start without a durable copy seeds nothing and reports bootstrap unavailable", async () => {
  const port = await freeLoopbackPort();
  const { listeners, signals } = captureSignals();
  const origin = await startEnvApi(port, signals, productionEnv);
  try {
    const bootstrap = await getBootstrap(port, origin);
    expect([bootstrap.status, bootstrap.body.includes("EnvApp")]).toEqual([503, false]);
    expect((await sendLoopback(port, "/healthz", { method: "GET" })).status).toBe(200);
  } finally {
    listeners.get("SIGINT")?.();
    await waitForClosed(port);
  }
});

test("starts a real server from environment settings and closes it on SIGINT", async () => {
  const port = await freeLoopbackPort();
  const { listeners, signals } = captureSignals();
  const origin = await startEnvApi(port, signals);
  try {
    const response = await getBootstrap(port, origin);
    expect(response.status).toBe(200);
    expect(response.allowOrigin).toBe(origin);
    expect(JSON.parse(response.body)).toEqual({
      json: { appName: "EnvApp", artifactTypes: [{ key: "env", label: "Env" }] },
    });
    expect([...listeners.keys()]).toEqual(["SIGINT", "SIGTERM"]);
  } finally {
    listeners.get("SIGINT")?.();
    await waitForClosed(port);
  }
});

test("a production-profile start serves bootstrap from the copy in the private settings bucket", async () => {
  const { server, binding } = await startFakeR2Bucket("public-settings", settingsCredentials);
  onTestFinished(() => server.close());
  const copy = createR2CopyStorage({ binding, ...loadOutboundBudgets({}).r2 });
  const settings = { appName: "BucketApp", artifactTypes: [{ key: "r2", label: "R2", available: true }] };
  await initializePublicCopy(copy, settings, "2026-12-25T09:00:00.000Z");
  const port = await freeLoopbackPort();
  const { listeners, signals } = captureSignals();
  const origin = await startEnvApi(port, signals, {
    ...productionEnv,
    PUBLIC_SETTINGS_R2_ENDPOINT: binding.endpoint,
    PUBLIC_SETTINGS_R2_BUCKET: binding.bucket,
    PUBLIC_SETTINGS_R2_ACCESS_KEY_ID: settingsCredentials.accessKeyId,
    PUBLIC_SETTINGS_R2_SECRET_ACCESS_KEY: settingsCredentials.secretAccessKey,
  });
  try {
    const bootstrap = await getBootstrap(port, origin);
    expect([bootstrap.status, JSON.parse(bootstrap.body)]).toEqual([
      200,
      { json: { appName: "BucketApp", artifactTypes: [{ key: "r2", label: "R2" }] } },
    ]);
  } finally {
    listeners.get("SIGINT")?.();
    await waitForClosed(port);
  }
});
