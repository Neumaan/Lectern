import { expect, test } from "vitest";
import { createLogger } from "../index.ts";

function headersOf(record: unknown, key: "req" | "res"): object {
  if (typeof record !== "object" || record === null || !(key in record)) {
    throw new Error(`Expected ${key} field in log line.`);
  }
  const section: unknown = Reflect.get(record, key);
  if (typeof section !== "object" || section === null || !("headers" in section)) {
    throw new Error(`Expected ${key}.headers field in log line.`);
  }
  const headers: unknown = Reflect.get(section, "headers");
  if (typeof headers !== "object" || headers === null) {
    throw new Error(`Expected ${key}.headers object in log line.`);
  }
  return headers;
}

test("redacts credentials while retaining request metadata", () => {
  const chunks: string[] = [];
  const logger = createLogger({ write: (chunk) => chunks.push(chunk) });
  logger.info(
    {
      req: {
        method: "GET",
        headers: { authorization: "test-value", cookie: "test-value", accept: "application/json" },
      },
      res: { headers: { "set-cookie": "test-value" } },
    },
    "request",
  );
  expect(chunks.join("")).toContain('"accept":"application/json"');
  expect(chunks.join("")).toContain('"method":"GET"');
  expect(chunks.join("")).not.toContain("test-value");
  const [record] = chunks.join("").trim().split("\n");
  if (!record) throw new Error("Expected a log line.");
  const parsed: unknown = JSON.parse(record);
  const reqHeaders = headersOf(parsed, "req");
  const resHeaders = headersOf(parsed, "res");
  expect(Object.hasOwn(reqHeaders, "authorization")).toBe(false);
  expect(Object.hasOwn(reqHeaders, "cookie")).toBe(false);
  expect(Object.hasOwn(resHeaders, "set-cookie")).toBe(false);
  expect(createLogger().bindings()).toEqual({});
});

/** A log line as the API would record a webhook request, its answer, an outbound call and its settings. */
const recorded = {
  req: {
    url: "/webhooks/local",
    headers: {
      authorization: "Bearer recorded-session-jwt",
      cookie: "lectern_session=recorded-cookie; __session=recorded-clerk-cookie",
      "x-webhook-signature": "sha256=recorded-signature",
      "svix-signature": "v1,recorded-clerk-signature",
      "webhook-signature": "v1,recorded-dodo-signature",
      "x-workspace-proxy-secret": "recorded-proxy-header",
      "x-request-id": "req-1",
    },
  },
  res: { headers: { "set-cookie": ["lectern_session=recorded-grant"], "cache-control": "no-store" } },
  headers: {
    "x-sentry-auth": "Sentry sentry_key=recorded-key",
    "api-key": "recorded-brevo-key",
    "content-type": "application/json",
  },
  brevo: { apiKey: "recorded-brevo-key", deadlineMs: 5000 },
  token: "recorded-grant",
  grant: { token: "recorded-grant", maxAgeSeconds: 28_800 },
  minted: { jwt: "recorded-minted-jwt" },
  clerk: { secretKey: "recorded-secret-key", jwtKey: "recorded-jwt-key", issuer: "https://clerk.test" },
  webhook: { provider: "local", signingSecret: "recorded-signing-secret" },
  readinessToken: "recorded-readiness",
  workspaceProxySecret: "recorded-proxy-secret",
  credentials: { accessKeyId: "recorded-key-id", secretAccessKey: "recorded-access-key" },
  database: { appUrl: "postgres://app:recorded@db/app", migrationUrl: "postgres://m:recorded@db/app" },
};

test("removes every credential header and field the API and workspace server handle", () => {
  const chunks: string[] = [];
  createLogger({ write: (chunk) => chunks.push(chunk) }).warn(recorded, "request");
  expect(chunks.join("")).not.toContain("recorded");
  const parsed: unknown = JSON.parse(chunks.join(""));
  if (typeof parsed !== "object" || parsed === null) throw new Error("Expected a log record.");
  const line = Object.fromEntries(
    Object.entries(parsed).filter(([key]) => !["time", "pid", "hostname"].includes(key)),
  );
  expect(line).toEqual({
    level: 40,
    req: { url: "/webhooks/local", headers: { "x-request-id": "req-1" } },
    res: { headers: { "cache-control": "no-store" } },
    headers: { "content-type": "application/json" },
    brevo: { deadlineMs: 5000 },
    grant: { maxAgeSeconds: 28_800 },
    minted: {},
    clerk: { issuer: "https://clerk.test" },
    webhook: { provider: "local" },
    credentials: {},
    database: {},
    msg: "request",
  });
});
