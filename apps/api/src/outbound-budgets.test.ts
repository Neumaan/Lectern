import { createSign, generateKeyPairSync } from "node:crypto";
import { request } from "node:http";
import { createServer } from "node:net";
import { afterEach, expect, test } from "vitest";
import { createLocalHttpServerHarness, readRequestBody } from "../../../tests/fakes/local-http-server.ts";
import { createFakeR2Server, settingsCredentials } from "../../../tests/fakes/r2-bucket-server.ts";
import { start } from "./index.ts";
import { runPublicSettingsInit } from "./initialize-public-settings.ts";

const workspaceOrigin = "http://workspace.example.test";
const issuer = "https://clerk.example.test";
const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const clerkApi = createLocalHttpServerHarness();
const r2 = createFakeR2Server({
  now: () => Date.now(),
  buckets: [{ name: "public-settings", credentials: settingsCredentials }],
});
const running: (() => void)[] = [];

afterEach(async () => {
  for (const stop of running.splice(0)) stop();
  await clerkApi.close();
  await r2.close();
});

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const probe = createServer().listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() => resolve(typeof address === "object" && address !== null ? address.port : 0));
    });
  });
}

/** Starts the API the way production does: from the environment alone, through `start`. */
async function startApi(env: NodeJS.ProcessEnv): Promise<number> {
  const port = await freePort();
  const listeners = new Map<string, () => void>();
  await start(
    undefined,
    { APP_PROFILE: "local", PORT: String(port), WORKSPACE_ORIGIN: workspaceOrigin, ...env },
    {
      once: (event, listener) => listeners.set(event, listener),
    },
  );
  running.push(() => listeners.get("SIGTERM")?.());
  return port;
}

function call(port: number, method: "GET" | "POST", path: string, headers: Record<string, string> = {}) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path, method, headers, timeout: 5_000 }, (res) => {
      let body = "";
      res.on("data", (chunk: Buffer) => (body += chunk.toString("utf8")));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
    });
    req.on("error", reject);
    req.end();
  });
}

function browserSessionToken(): string {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const nowSeconds = Math.floor(Date.now() / 1_000);
  const claims = {
    iss: issuer,
    azp: workspaceOrigin,
    sid: "sess_budget",
    sub: "user_budget",
    iat: nowSeconds - 5,
  };
  // Clerk marks session tokens with this header category; @clerk/backend 3.41 rejects a token without it.
  const header = { alg: "RS256", typ: "JWT", cat: "cl_B7d4PD111AAA" };
  const unsigned = `${part(header)}.${part({ ...claims, nbf: nowSeconds - 5, exp: nowSeconds + 300 })}`;
  return `${unsigned}.${createSign("RSA-SHA256").update(unsigned).sign(keys.privateKey).toString("base64url")}`;
}

/** A Clerk Backend API whose first session lookup fails with 503 or answers late, and that records what is minted. */
async function startClerkApi(firstLookup: "unavailable" | "slow") {
  const calls: string[] = [];
  const minted: unknown[] = [];
  const base = await clerkApi.start((req, res) => {
    calls.push(`${req.method ?? ""} ${req.url ?? ""}`);
    void readRequestBody(req).then(async (body) => {
      if (req.method === "POST") minted.push(JSON.parse(body));
      const first = req.method === "GET" && calls.filter((call) => call.startsWith("GET")).length === 1;
      if (first && firstLookup === "slow") await new Promise((resolve) => setTimeout(resolve, 400));
      res.writeHead(first && firstLookup === "unavailable" ? 503 : 200, { "content-type": "application/json" });
      res.end(
        JSON.stringify(
          req.method === "POST"
            ? { jwt: "minted.workspace.session" }
            : { status: "active", user_id: "user_budget" },
        ),
      );
      return undefined;
    });
  });
  return { base, calls, minted };
}

const unavailable = "unavailable";
test.each([
  ["limits.json and providers.json defaults", unavailable, {}, { status: 401, maxAgeSeconds: [], lookups: 1 }],
  // The route guard looks the session up (503, then 200) and the exchange looks it up again.
  [
    "a longer Clerk budget",
    unavailable,
    { CLERK_MAX_ATTEMPTS: "2" },
    { status: 200, maxAgeSeconds: [28_800], lookups: 3 },
  ],
  [
    "a longer Clerk budget and a shorter session lifetime",
    unavailable,
    { CLERK_MAX_ATTEMPTS: "2", HTTP_BASE_BACKOFF_MS: "10", WORKSPACE_SESSION_LIFETIME_SECONDS: "3600" },
    { status: 200, maxAgeSeconds: [3_600], lookups: 3 },
  ],
  // A 400 ms answer fits the 1500 ms providers.json deadline and misses a 200 ms one.
  ["the providers.json Clerk deadline", "slow", {}, { status: 200, maxAgeSeconds: [28_800], lookups: 2 }],
  [
    "a shorter Clerk deadline",
    "slow",
    { CLERK_DEADLINE_MS: "200" },
    { status: 401, maxAgeSeconds: [], lookups: 1 },
  ],
] as const)("the API calls Clerk with %s", async (_label, firstLookup, overrides, expected) => {
  const clerk = await startClerkApi(firstLookup);
  const api = await startApi({
    AUTH_MODE: "clerk",
    CLERK_JWT_KEY: keys.publicKey.export({ type: "spki", format: "pem" }).toString(),
    CLERK_SECRET_KEY: "test-secret-key",
    CLERK_ISSUER: issuer,
    CLERK_API_BASE_URL: `${clerk.base}/v1`,
    ...overrides,
  });
  const response = await call(api, "POST", "/private/session/exchange", {
    authorization: `Bearer ${browserSessionToken()}`,
  });
  expect(response.status).toBe(expected.status);
  const grants = expected.maxAgeSeconds.map((maxAgeSeconds) => ({
    token: "minted.workspace.session",
    maxAgeSeconds,
  }));
  expect(response.status === 200 ? [JSON.parse(response.body)] : []).toEqual(grants);
  expect(clerk.minted).toEqual(expected.maxAgeSeconds.map((seconds) => ({ expires_in_seconds: seconds })));
  expect(clerk.calls.filter((line) => line.startsWith("GET"))).toEqual(
    Array.from({ length: expected.lookups }, () => "GET /v1/sessions/sess_budget"),
  );
});

test("the API refuses to start when a provider budget exceeds the process HTTP budget", async () => {
  const errors: string[] = [];
  const listened: unknown[] = [];
  const api = {
    listen: (options: unknown) => Promise.resolve(listened.push(options)),
    close: () => Promise.resolve(),
    log: { error: (message: string) => void errors.push(message) },
  };
  try {
    await start(
      api,
      { APP_PROFILE: "local", CLERK_MAX_ATTEMPTS: "2", HTTP_MAX_ATTEMPTS: "1" },
      { once: () => {} },
    );
    expect(listened).toEqual([]);
    expect(errors).toEqual([
      "Invalid CLERK_MAX_ATTEMPTS. It must not exceed HTTP_MAX_ATTEMPTS, the process HTTP budget.",
    ]);
    expect(process.exitCode).toBe(1);
  } finally {
    process.exitCode = undefined;
  }
});

test.each([
  ["providers.json", {}, 503],
  ["an R2 budget from the environment", { R2_MAX_ATTEMPTS: "2" }, 200],
] as const)("the API reads the durable settings copy within %s", async (_label, overrides, status) => {
  const endpoint = await r2.start();
  const bucket = {
    PUBLIC_SETTINGS_R2_ENDPOINT: endpoint,
    PUBLIC_SETTINGS_R2_BUCKET: "public-settings",
    PUBLIC_SETTINGS_R2_ACCESS_KEY_ID: settingsCredentials.accessKeyId,
    PUBLIC_SETTINGS_R2_SECRET_ACCESS_KEY: settingsCredentials.secretAccessKey,
    ...overrides,
  };
  const logger = { info() {}, error() {} };
  expect(await runPublicSettingsInit({ APP_PROFILE: "local", ...bucket }, logger)).toBe(0);
  const api = await startApi(bucket);
  r2.failNext("GET", 503);
  expect((await call(api, "GET", "/public/content")).status).toBe(status);
});
