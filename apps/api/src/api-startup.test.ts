import { defaultProductSettings } from "@acme/config";
import { createLogger } from "@acme/logger";
import { expect, test } from "vitest";
import { bindShutdown, loadApiStartup } from "./api-startup.ts";

test("only an API with Dodo credentials can check products, within its HTTP budget", () => {
  const env = { APP_PROFILE: "local", DODO_API_BASE_URL: "http://localhost:8011", DODO_DEADLINE_MS: "750" };
  expect(loadApiStartup(env).options.billing).toBeUndefined();
  const check = {
    CATALOG_CHECK_DEADLINE_MS: "900",
    CATALOG_CHECK_MAX_PARALLEL: "4",
    CHECKOUT_SESSION_MINUTES: "45",
    DODO_CHECKOUT_ORIGIN: "https://checkout.dodopayments.com",
  };
  const { billing } = loadApiStartup({ ...env, ...check, DODO_API_KEY: "offline" }).options;
  expect(billing).toMatchObject({
    dodo: {
      apiBaseUrl: "http://localhost:8011",
      apiKey: "offline",
      checkoutOrigin: "https://checkout.dodopayments.com",
      deadlineMs: 750,
    },
    catalogCheck: { deadlineMs: 900, maxParallel: 4 },
    checkout: { sessionMinutes: 45 },
  });
  expect(() => loadApiStartup({ ...env, DODO_API_KEY: " " })).toThrow("DODO_API_KEY");
  expect(() => loadApiStartup({ ...env, DODO_DEADLINE_MS: "9000" })).toThrow("DODO_DEADLINE_MS");
});

test("a failed Dodo call is logged with its code and status only", () => {
  const lines: string[] = [];
  const logger = createLogger({ write: (line) => void lines.push(line) });
  const { billing } = loadApiStartup({ APP_PROFILE: "local", DODO_API_KEY: "offline-key" }, logger).options;
  billing?.dodo.onFailure?.({ code: "UPSTREAM_ERROR", status: 401 });
  expect(lines.map((line) => JSON.parse(line) as unknown)).toEqual([
    expect.objectContaining({ level: 40, msg: "Dodo request failed", errCode: "UPSTREAM_ERROR", status: 401 }),
  ]);
  expect(lines.join("")).not.toContain("offline-key");
});

test("refuses settings delivery attempts outside the limits.json bounds", () => {
  expect(() => loadApiStartup({ APP_PROFILE: "local", SETTINGS_DELIVERY_MAX_ATTEMPTS: "11" })).toThrow(
    "Invalid SETTINGS_DELIVERY_MAX_ATTEMPTS. Supply an integer from 1 to 10.",
  );
});

test("loads the operations tenant and second-factor window for staff authorization", () => {
  const tenant = "0199f0c0-0000-7000-8000-000000000005";
  const startup = loadApiStartup({
    APP_PROFILE: "local",
    OPERATIONS_TENANT_ID: tenant,
    STAFF_SECOND_FACTOR_MAX_AGE_SECONDS: "300",
  });
  expect(startup.options.staffAuthorization).toEqual({
    operationsTenantId: tenant,
    staffSecondFactorMaxAgeSeconds: 300,
  });
});

test("loads the email-change sign-in window within limits.json bounds", () => {
  expect(loadApiStartup({ APP_PROFILE: "local" }).options.emailChangeSignInWindowSeconds).toBe(600);
  expect(
    loadApiStartup({ APP_PROFILE: "local", EMAIL_CHANGE_SIGN_IN_WINDOW_SECONDS: "1200" }).options
      .emailChangeSignInWindowSeconds,
  ).toBe(1200);
  expect(() => loadApiStartup({ APP_PROFILE: "local", EMAIL_CHANGE_SIGN_IN_WINDOW_SECONDS: "299" })).toThrow(
    "Invalid EMAIL_CHANGE_SIGN_IN_WINDOW_SECONDS. Supply an integer from 300 to 3600.",
  );
});

test("refuses an Upstash deadline above the process HTTP budget and composes a rate limiter when configured", () => {
  expect(() =>
    loadApiStartup({
      APP_PROFILE: "local",
      HTTP_DEADLINE_MS: "500",
      CLERK_DEADLINE_MS: "500",
      R2_DEADLINE_MS: "500",
      SENTRY_DEADLINE_MS: "500",
      UPSTASH_DEADLINE_MS: "600",
    }),
  ).toThrow("Invalid UPSTASH_DEADLINE_MS. It must not exceed HTTP_DEADLINE_MS, the process HTTP budget.");

  expect(loadApiStartup({ APP_PROFILE: "local" }).options.rateLimiter).toBeUndefined();
  const configured = loadApiStartup({
    APP_PROFILE: "local",
    UPSTASH_API_BASE_URL: "http://127.0.0.1:4012",
    UPSTASH_REDIS_REST_TOKEN: "local-token",
  });
  expect(typeof configured.options.rateLimiter?.check).toBe("function");
});

test("closes the API once for repeated signals and reports a failed close", async () => {
  const listeners = new Map<string, () => void>();
  const errors: string[] = [];
  let closes = 0;
  const api = {
    close: () => {
      closes += 1;
      return Promise.reject(new Error("socket stuck"));
    },
    log: { error: (message: string) => void errors.push(message) },
  };
  bindShutdown(api, { once: (event, listener) => listeners.set(event, listener) });
  try {
    listeners.get("SIGTERM")?.();
    listeners.get("SIGINT")?.();
    await expect.poll(() => errors).toEqual(["API shutdown failed"]);
    expect([closes, process.exitCode]).toEqual([1, 1]);
  } finally {
    process.exitCode = undefined;
  }
});

test("only an API with a Brevo key and a sender can send email, within its HTTP budget", () => {
  const env = { APP_PROFILE: "local", BREVO_API_BASE_URL: "http://localhost:8012/v3", EMAIL_MAX_ATTEMPTS: "4" };
  expect(loadApiStartup(env).email.brevo).toBeUndefined();
  const sender = { BREVO_SENDER_NAME: "Lectern", BREVO_SENDER_EMAIL: "billing@lectern.test" };
  const { brevo, delivery } = loadApiStartup({ ...env, ...sender, BREVO_API_KEY: "offline" }).email;
  expect(brevo).toMatchObject({
    apiBaseUrl: "http://localhost:8012/v3",
    apiKey: "offline",
    maxAttempts: 1,
    sender: { name: "Lectern", email: "billing@lectern.test" },
  });
  expect(delivery).toMatchObject({ maxAttempts: 4, baseRetryMs: 60_000 });
  expect(() => loadApiStartup({ ...env, BREVO_API_KEY: "offline" })).toThrow(
    "Fields: BREVO_SENDER_NAME, BREVO_SENDER_EMAIL",
  );
  const headerInjection = { ...sender, BREVO_SENDER_NAME: "Lectern\r\nBcc: x", BREVO_API_KEY: "offline" };
  expect(() => loadApiStartup({ ...env, ...headerInjection })).toThrow("BREVO_SENDER_NAME");
  expect(() => loadApiStartup({ ...env, BREVO_DEADLINE_MS: "9000" })).toThrow("BREVO_DEADLINE_MS");
});

function hostedEnv(environment: "staging" | "production") {
  return {
    APP_ENVIRONMENT: environment,
    PORT: "10000",
    WORKSPACE_ORIGIN: "https://app.example.test",
    PRODUCT_SETTINGS_JSON: JSON.stringify(defaultProductSettings),
    APP_DATABASE_URL: "postgresql://slides_app:synthetic@pool.example.test:5432/slides",
    APP_DATABASE_TARGET: "pool.example.test:5432/slides",
    RELEASE_IDENTITY: "a".repeat(40),
    DB_CONNECT_TIMEOUT_MS: "3000",
    DB_IDLE_TIMEOUT_MS: "10000",
    DB_STATEMENT_TIMEOUT_MS: "5000",
    DB_MAX_CONNECTIONS: "4",
    PUBLIC_SETTINGS_R2_ENDPOINT: "https://acct.r2.cloudflarestorage.com",
    PUBLIC_SETTINGS_R2_BUCKET: "lectern-staging-settings",
    PUBLIC_SETTINGS_R2_ACCESS_KEY_ID: "settings-key",
    PUBLIC_SETTINGS_R2_SECRET_ACCESS_KEY: "settings-secret",
  };
}

test("starts a hosted API without billing or email settings and warns once for each missing one", () => {
  const lines: string[] = [];
  const logger = createLogger({ write: (line) => void lines.push(line) });
  const startup = loadApiStartup(hostedEnv("staging"), logger);
  expect(startup.options.billing).toBeUndefined();
  expect(startup.options.dodoWebhook).toBeUndefined();
  expect(startup.email.brevo).toBeUndefined();
  expect(lines.map((line) => JSON.parse(line) as unknown)).toEqual([
    expect.objectContaining({
      level: 40,
      msg: "Rate limiting is not configured. The hosted API runs without it.",
    }),
    expect.objectContaining({
      level: 40,
      msg: "The Clerk webhook is not configured. The hosted API runs without it.",
    }),
    expect.objectContaining({
      level: 40,
      msg: "The workspace proxy secret is not configured. The hosted API runs without it.",
    }),
    expect.objectContaining({
      level: 40,
      msg: "Billing (Dodo) is not configured. The hosted API runs without it.",
    }),
    expect.objectContaining({
      level: 40,
      msg: "The Dodo webhook is not configured. The hosted API runs without it.",
    }),
    expect.objectContaining({
      level: 40,
      msg: "Email delivery (Brevo) is not configured. The hosted API runs without it.",
    }),
  ]);
});

test("stops hosted startup when a live Dodo key is used in staging or a test key in production", () => {
  const live = "live_canary_dodo_key";
  const testKey = "test_canary_dodo_key";
  expect(() => loadApiStartup({ ...hostedEnv("staging"), DODO_API_KEY: live })).toThrow("DODO_API_KEY");
  expect(() => loadApiStartup({ ...hostedEnv("staging"), DODO_API_KEY: live })).not.toThrow("canary");
  expect(() => loadApiStartup({ ...hostedEnv("production"), DODO_API_KEY: testKey })).toThrow("DODO_API_KEY");
  expect(() => loadApiStartup({ ...hostedEnv("production"), DODO_API_KEY: testKey })).not.toThrow("canary");
});
