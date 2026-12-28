import { createSign, generateKeyPairSync } from "node:crypto";
import { request } from "node:http";
import { createServer } from "node:net";
import { privateSessionGrantSchema } from "@acme/api-contract";
import { createDatabase, parseAppDatabaseEnv } from "@acme/db";
import { tenantIdSchema } from "@acme/ids";
import { afterEach, expect, test } from "vitest";
import { createLocalHttpServerHarness, readRequestBody } from "../../../tests/fakes/local-http-server.ts";
import { createFakeR2Server, settingsCredentials } from "../../../tests/fakes/r2-bucket-server.ts";
import {
  createMigratedPgliteDatabase,
  createMigratedPglitePool,
} from "../../../tests/fakes/runtime-config-harness.ts";
import { runStaffCli } from "../../../tooling/db/staff-cli.ts";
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
async function startApi(env: NodeJS.ProcessEnv, resources: Parameters<typeof start>[3] = {}): Promise<number> {
  const port = await freePort();
  const listeners = new Map<string, () => void>();
  await start(
    undefined,
    { APP_PROFILE: "local", PORT: String(port), WORKSPACE_ORIGIN: workspaceOrigin, ...env },
    {
      once: (event, listener) => listeners.set(event, listener),
    },
    resources,
  );
  running.push(() => listeners.get("SIGTERM")?.());
  return port;
}

function call(
  port: number,
  method: "GET" | "POST",
  path: string,
  { headers = {}, body = "" }: { headers?: Record<string, string>; body?: string } = {},
) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path, method, headers, timeout: 5_000 }, (res) => {
      let body = "";
      res.on("data", (chunk: Buffer) => (body += chunk.toString("utf8")));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
    });
    req.on("error", reject);
    req.end(body);
  });
}

function signedToken(extra: Record<string, unknown> = {}): string {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const nowSeconds = Math.floor(Date.now() / 1_000);
  const claims = {
    iss: issuer,
    azp: workspaceOrigin,
    sid: "sess_budget",
    sub: "user_budget",
    iat: nowSeconds - 5,
    ...extra,
  };
  // Clerk marks session tokens with this header category; @clerk/backend 3.41 rejects a token without it.
  const header = { alg: "RS256", typ: "JWT", cat: "cl_B7d4PD111AAA" };
  const unsigned = `${part(header)}.${part({ ...claims, nbf: nowSeconds - 5, exp: nowSeconds + 300 })}`;
  return `${unsigned}.${createSign("RSA-SHA256").update(unsigned).sign(keys.privateKey).toString("base64url")}`;
}

function browserSessionToken(): string {
  return signedToken();
}

/** A Clerk Backend API whose first session lookup fails with 503 or answers late, and that records what is minted. */
async function startClerkApi(firstLookup: "unavailable" | "slow", mintedJwt = "minted.workspace.session") {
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
        JSON.stringify(req.method === "POST" ? { jwt: mintedJwt } : { status: "active", user_id: "user_budget" }),
      );
      return undefined;
    });
  });
  return { base, calls, minted };
}

const unavailable = "unavailable";
test.each([
  ["limits.json and providers.json defaults", unavailable, {}, { status: 401, maxAgeSeconds: [], lookups: 1 }],
  // The exchange checks the Clerk session, retrying within the configured budget.
  [
    "a longer Clerk budget",
    unavailable,
    { CLERK_MAX_ATTEMPTS: "2" },
    { status: 200, maxAgeSeconds: [28_800], lookups: 2 },
  ],
  [
    "a longer Clerk budget and a shorter session lifetime",
    unavailable,
    { CLERK_MAX_ATTEMPTS: "2", HTTP_BASE_BACKOFF_MS: "10", WORKSPACE_SESSION_LIFETIME_SECONDS: "3600" },
    { status: 200, maxAgeSeconds: [3_600], lookups: 2 },
  ],
  // A 400 ms answer fits the 1500 ms providers.json deadline and misses a 200 ms one.
  ["the providers.json Clerk deadline", "slow", {}, { status: 200, maxAgeSeconds: [28_800], lookups: 1 }],
  [
    "a shorter Clerk deadline",
    "slow",
    { CLERK_DEADLINE_MS: "200" },
    { status: 401, maxAgeSeconds: [], lookups: 1 },
  ],
] as const)(
  "the API calls Clerk with %s",
  async (_label, firstLookup, overrides, expected) => {
    const clerk = await startClerkApi(firstLookup);
    const api = await startApi(
      {
        AUTH_MODE: "clerk",
        CLERK_JWT_KEY: keys.publicKey.export({ type: "spki", format: "pem" }).toString(),
        CLERK_SECRET_KEY: "test-secret-key",
        CLERK_ISSUER: issuer,
        CLERK_API_BASE_URL: `${clerk.base}/v1`,
        ...overrides,
      },
      { database: await createMigratedPgliteDatabase({ useRuntimeRole: true }) },
    );
    const response = await call(api, "POST", "/private/session/exchange", {
      headers: { authorization: `Bearer ${browserSessionToken()}` },
    });
    expect(response.status).toBe(expected.status);
    if (response.status === 200) {
      const parsed = privateSessionGrantSchema.parse(JSON.parse(response.body));
      expect(parsed.token).toBe("minted.workspace.session");
      expect(parsed.maxAgeSeconds).toBeGreaterThan(604_000);
      expect(parsed.maxAgeSeconds).toBeLessThanOrEqual(604_800);
    }
    expect(clerk.minted).toEqual(expected.maxAgeSeconds.map((seconds) => ({ expires_in_seconds: seconds })));
    expect(clerk.calls.filter((line) => line.startsWith("GET"))).toEqual(
      Array.from({ length: expected.lookups }, () => "GET /v1/sessions/sess_budget"),
    );
  },
  30_000,
);

const refusal = "Invalid CLERK_MAX_ATTEMPTS. It must not exceed HTTP_MAX_ATTEMPTS, the process HTTP budget.";
test.each([
  [
    "refuses to start when the Clerk attempts exceed",
    { CLERK_MAX_ATTEMPTS: "2", HTTP_MAX_ATTEMPTS: "1" },
    [refusal],
  ],
  // Render and Infisical allow 3 attempts, but only the staging tooling calls them.
  ["starts with HTTP_MAX_ATTEMPTS=2, below the Render and Infisical attempts of", { HTTP_MAX_ATTEMPTS: "2" }, []],
  ["starts with an R2 deadline within", { HTTP_DEADLINE_MS: "4000", R2_DEADLINE_MS: "3000" }, []],
] as const)("the API %s the process HTTP budget", async (_label, env, expectedErrors) => {
  const errors: string[] = [];
  const listened: unknown[] = [];
  const api = {
    listen: (options: unknown) => Promise.resolve(listened.push(options)),
    close: () => Promise.resolve(),
    log: { error: (message: string) => void errors.push(message) },
  };
  try {
    await start(api, { APP_PROFILE: "local", ...env }, { once: () => {} });
    expect(errors).toEqual(expectedErrors);
    expect(listened).toHaveLength(expectedErrors.length === 0 ? 1 : 0);
    expect(process.exitCode).toBe(expectedErrors.length === 0 ? undefined : 1);
  } finally {
    process.exitCode = undefined;
  }
});

/** Publishes the settings copy to the fake R2 bucket, then starts the API that reads it. */
async function startApiWithSettingsCopy(
  overrides: NodeJS.ProcessEnv,
  resources: Parameters<typeof start>[3] = {},
) {
  const endpoint = await r2.start();
  const bucket = {
    PUBLIC_SETTINGS_R2_ENDPOINT: endpoint,
    PUBLIC_SETTINGS_R2_BUCKET: "public-settings",
    PUBLIC_SETTINGS_R2_ACCESS_KEY_ID: settingsCredentials.accessKeyId,
    PUBLIC_SETTINGS_R2_SECRET_ACCESS_KEY: settingsCredentials.secretAccessKey,
    ...overrides,
  };
  expect(await runPublicSettingsInit({ APP_PROFILE: "local", ...bucket }, { info() {}, error() {} })).toBe(0);
  return startApi(bucket, resources);
}

test.each([
  ["providers.json", {}, 503],
  ["an R2 budget from the environment", { R2_MAX_ATTEMPTS: "2" }, 200],
] as const)("the API reads the durable settings copy within %s", async (_label, overrides, status) => {
  const api = await startApiWithSettingsCopy(overrides);
  r2.failNext("GET", 503);
  expect((await call(api, "GET", "/public/content")).status).toBe(status);
});

// A copy answered after 1 s fits the 5 s providers.json R2 deadline and misses a 500 ms one.
test.each([
  ["the providers.json R2 deadline", {}, 200],
  ["a shorter R2 deadline from the environment", { R2_DEADLINE_MS: "500" }, 503],
] as const)("the API waits for the durable settings copy within %s", async (_label, overrides, status) => {
  const api = await startApiWithSettingsCopy(overrides);
  r2.delayNext("GET", 1_000);
  expect((await call(api, "GET", "/public/content")).status).toBe(status);
});

const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000005");
const attempts = (count: string) => ({ SETTINGS_DELIVERY_MAX_ATTEMPTS: count });
// R2 refuses a conditional PUT's precondition with 412, 409 or 404. Each means nothing was written, so a retry is safe.
const refusals = [412, 409, 404] as const;

test.each([
  ["the limits.json delivery attempts", {}, 2, { status: 200, puts: 3, appName: "LiveBrand" }],
  ["fewer delivery attempts", attempts("2"), 2, { status: 202, puts: 2, appName: "Lectern" }],
  ["a single delivery attempt", attempts("1"), 1, { status: 202, puts: 1, appName: "Lectern" }],
  ["more delivery attempts", attempts("4"), 3, { status: 200, puts: 4, appName: "LiveBrand" }],
] as const)(
  "the API delivers published settings within %s from the environment",
  async (_label, overrides, refused, expected) => {
    const staffToken = signedToken({ sts: "active", fva: [0, 0] });
    const clerk = await startClerkApi("unavailable", staffToken);
    const pool = await createMigratedPglitePool({ useRuntimeRole: true });
    const database = createDatabase(parseAppDatabaseEnv({ APP_PROFILE: "local" }), pool);
    const api = await startApiWithSettingsCopy(
      {
        AUTH_MODE: "clerk",
        CLERK_JWT_KEY: keys.publicKey.export({ type: "spki", format: "pem" }).toString(),
        CLERK_SECRET_KEY: "test-secret-key",
        CLERK_ISSUER: issuer,
        CLERK_API_BASE_URL: `${clerk.base}/v1`,
        CLERK_MAX_ATTEMPTS: "2",
        HTTP_BASE_BACKOFF_MS: "10",
        OPERATIONS_TENANT_ID: operationsTenantId,
        ...overrides,
      },
      { database },
    );
    const exchange = await call(api, "POST", "/private/session/exchange", {
      headers: { authorization: `Bearer ${browserSessionToken()}` },
    });
    expect(exchange.status).toBe(200);
    const account = await database.resolveAccount({ provider: "clerk", subject: "user_budget" });
    if (account === undefined) throw new Error("Fixture staff account was not provisioned");
    await pool.query("RESET ROLE");
    try {
      for (const permission of ["config:history", "config:publish"] as const) {
        await runStaffCli(["grant", account.userId, permission, "Delivery budget test"], {
          env: { APP_PROFILE: "local", OPERATIONS_TENANT_ID: operationsTenantId },
          openDatabase: () => ({ ...database, close: () => Promise.resolve() }),
          write: () => {},
        });
      }
    } finally {
      await pool.query("SET ROLE slides_app");
    }

    const putsBefore = r2.requests.filter((entry) => entry.method === "PUT").length;
    for (const status of refusals.slice(0, refused)) r2.failNext("PUT", status);

    const settings = {
      appName: "LiveBrand",
      artifactTypes: [{ key: "slides", label: "Slides", available: true }],
    };
    const body = JSON.stringify({ expectedVersion: 0, idempotencyKey: "delivery-budget", settings });
    const headers = { "content-type": "application/json", authorization: `Bearer ${staffToken}` };
    const publish = await call(api, "POST", "/internal/config/publish", { headers, body });

    expect(publish.status).toBe(expected.status);
    expect(r2.requests.filter((entry) => entry.method === "PUT").length - putsBefore).toBe(expected.puts);
    const bootstrap = await call(api, "GET", "/rpc/workspace/bootstrap");
    expect(JSON.parse(bootstrap.body)).toEqual({
      json: { appName: expected.appName, artifactTypes: [{ key: "slides", label: "Slides" }] },
    });
  },
  30_000,
);
