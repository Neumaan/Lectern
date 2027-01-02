import { expect, test } from "vitest";
import {
  defaultLimits,
  defaultProviders,
  limitsFor,
  parseLimitsEnv,
  parseOutboundEnv,
  parseProvidersEnv,
  ProviderBudgetError,
} from "../../index.ts";

test("declares each provider's endpoint and call budget", () => {
  expect(defaultProviders).toEqual({
    dodo: {
      apiBaseUrl: "https://test.dodopayments.com",
      checkoutOrigin: "https://test.checkout.dodopayments.com",
      deadlineMs: 2000,
      maxAttempts: 1,
    },
    brevo: { apiBaseUrl: "https://api.brevo.com/v3", deadlineMs: 3000, maxAttempts: 1 },
    clerk: { apiBaseUrl: "https://api.clerk.com/v1", deadlineMs: 1500, maxAttempts: 1 },
    r2: { deadlineMs: 5000, maxAttempts: 1 },
    sentry: { deadlineMs: 1500, maxAttempts: 1 },
    render: { apiBaseUrl: "https://api.render.com/v1", deadlineMs: 5000, maxAttempts: 3 },
    cloudflare: { apiBaseUrl: "https://api.cloudflare.com/client/v4", deadlineMs: 5000, maxAttempts: 1 },
    infisical: { apiBaseUrl: "https://app.infisical.com/api", deadlineMs: 5000, maxAttempts: 3 },
    keepAwake: { deadlineMs: 10_000, maxAttempts: 1 },
    upstash: { deadlineMs: 500, maxAttempts: 1 },
  });
});

test("Dodo takes the deployment endpoint and must fit the process budget", () => {
  const env = {
    DODO_API_BASE_URL: "http://localhost:9010/",
    DODO_CHECKOUT_ORIGIN: "https://checkout.dodopayments.com/",
    DODO_DEADLINE_MS: "800",
    DODO_MAX_ATTEMPTS: "2",
  };
  const { dodo } = parseProvidersEnv(env);
  expect(dodo).toEqual({
    apiBaseUrl: "http://localhost:9010",
    checkoutOrigin: "https://checkout.dodopayments.com",
    deadlineMs: 800,
    maxAttempts: 2,
  });
  expect(() => parseProvidersEnv({ ...env, APP_ENVIRONMENT: "staging" })).toThrow("DODO_API_BASE_URL");
  expect(() => parseOutboundEnv({ ...env, HTTP_MAX_ATTEMPTS: "1" }, ["dodo"])).toThrow(ProviderBudgetError);
});

test("Brevo takes the deployment endpoint and one attempt per send, within the process budget", () => {
  const env = { BREVO_API_BASE_URL: "http://localhost:9011/v3/", BREVO_DEADLINE_MS: "900" };
  const local = { apiBaseUrl: "http://localhost:9011/v3", deadlineMs: 900, maxAttempts: 1 };
  expect(parseProvidersEnv(env).brevo).toEqual(local);
  expect(() => parseProvidersEnv({ ...env, APP_ENVIRONMENT: "staging" })).toThrow("BREVO_API_BASE_URL");
  expect(() => parseProvidersEnv({ BREVO_MAX_ATTEMPTS: "2" })).toThrow("Invalid BREVO_MAX_ATTEMPTS.");
  expect(() => parseOutboundEnv({ ...env, HTTP_DEADLINE_MS: "800" }, ["brevo"])).toThrow(ProviderBudgetError);
});

test("reads the per-environment Upstash endpoint and a single-attempt deadline", () => {
  expect(parseProvidersEnv({}).upstash).toEqual({ deadlineMs: 500, maxAttempts: 1 });
  expect(
    parseProvidersEnv({ UPSTASH_API_BASE_URL: "http://127.0.0.1:4012/", UPSTASH_DEADLINE_MS: "250" }).upstash,
  ).toEqual({ apiBaseUrl: "http://127.0.0.1:4012", deadlineMs: 250, maxAttempts: 1 });
  expect(() => parseProvidersEnv({ UPSTASH_DEADLINE_MS: "5001" })).toThrow(
    "Invalid UPSTASH_DEADLINE_MS. Supply an integer from 50 to 5000.",
  );
  expect(() => parseProvidersEnv({ UPSTASH_MAX_ATTEMPTS: "2" })).toThrow(
    "Invalid UPSTASH_MAX_ATTEMPTS. Supply an integer from 1 to 1.",
  );
});

test("lets the operator tooling point Render and Infisical at another endpoint within bounds", () => {
  const tuned = parseProvidersEnv({
    RENDER_API_BASE_URL: "http://127.0.0.1:4011/render/",
    INFISICAL_API_BASE_URL: "http://127.0.0.1:4011/infisical",
    INFISICAL_DEADLINE_MS: "8000",
    RENDER_MAX_ATTEMPTS: "1",
  });
  expect(tuned.render).toEqual({ apiBaseUrl: "http://127.0.0.1:4011/render", deadlineMs: 5000, maxAttempts: 1 });
  expect(tuned.infisical).toEqual({
    apiBaseUrl: "http://127.0.0.1:4011/infisical",
    deadlineMs: 8000,
    maxAttempts: 3,
  });
  expect(() =>
    parseProvidersEnv({ APP_ENVIRONMENT: "staging", INFISICAL_API_BASE_URL: "http://app.infisical.test/api" }),
  ).toThrow("Invalid INFISICAL_API_BASE_URL. Supply an HTTPS URL without credentials, query or fragment.");
  expect(() => parseProvidersEnv({ RENDER_MAX_ATTEMPTS: "4" })).toThrow("Invalid RENDER_MAX_ATTEMPTS.");
});

test("lets environments tune provider settings within their bounds", () => {
  expect(parseProvidersEnv({})).toEqual(defaultProviders);
  const tuned = parseProvidersEnv({
    CLERK_API_BASE_URL: "http://127.0.0.1:4010/v1/",
    CLERK_DEADLINE_MS: "2500",
    R2_MAX_ATTEMPTS: "2",
  });
  expect(tuned.clerk).toEqual({ apiBaseUrl: "http://127.0.0.1:4010/v1", deadlineMs: 2500, maxAttempts: 1 });
  expect(tuned.r2).toEqual({ deadlineMs: 5000, maxAttempts: 2 });
  expect(() => parseProvidersEnv({ R2_DEADLINE_MS: "100" })).toThrow(
    "Invalid R2_DEADLINE_MS. Supply an integer from 500 to 60000.",
  );
  expect(() => parseProvidersEnv({ CLERK_MAX_ATTEMPTS: "4" })).toThrow("Invalid CLERK_MAX_ATTEMPTS.");
});

test("bounds the keep-awake ping to one attempt within a 30-second deadline", () => {
  expect(parseProvidersEnv({ KEEP_AWAKE_DEADLINE_MS: "100", KEEP_AWAKE_MAX_ATTEMPTS: "1" }).keepAwake).toEqual({
    deadlineMs: 100,
    maxAttempts: 1,
  });
  expect(() => parseProvidersEnv({ KEEP_AWAKE_DEADLINE_MS: "30001" })).toThrow(
    "Invalid KEEP_AWAKE_DEADLINE_MS. Supply an integer from 100 to 30000.",
  );
  expect(() => parseProvidersEnv({ KEEP_AWAKE_DEADLINE_MS: "1e4" })).toThrow("Invalid KEEP_AWAKE_DEADLINE_MS.");
  expect(() => parseProvidersEnv({ KEEP_AWAKE_MAX_ATTEMPTS: "2" })).toThrow(
    "Invalid KEEP_AWAKE_MAX_ATTEMPTS. Supply an integer from 1 to 1.",
  );
});

test("requires HTTPS provider endpoints in hosted environments", () => {
  expect(() =>
    parseProvidersEnv({ APP_ENVIRONMENT: "staging", CLERK_API_BASE_URL: "http://api.clerk.test/v1" }),
  ).toThrow("Invalid CLERK_API_BASE_URL. Supply an HTTPS URL without credentials, query or fragment.");
  expect(() => parseProvidersEnv({ CLERK_API_BASE_URL: "https://user:pass@api.clerk.com/v1" })).toThrow(
    "Invalid CLERK_API_BASE_URL.",
  );
  expect(
    parseProvidersEnv({ APP_ENVIRONMENT: "production", CLERK_API_BASE_URL: "https://api.clerk.com/v1" }).clerk
      .apiBaseUrl,
  ).toBe("https://api.clerk.com/v1");
});

const api = ["clerk", "r2"] as const;
const secretSync = ["render", "infisical"] as const;

// The keep-awake ping's 10 s default exceeds the 8 s HTTP deadline, but its Worker has no HTTP budget to check.
test("reads the limits, the process HTTP budget and every provider budget together", () => {
  expect(defaultProviders.keepAwake.deadlineMs).toBeGreaterThan(limitsFor("http", defaultLimits).deadlineMs);
  expect(parseOutboundEnv({}, [...api, ...secretSync])).toEqual({
    limits: defaultLimits,
    http: limitsFor("http", defaultLimits),
    providers: defaultProviders,
  });
  expect(
    parseOutboundEnv({ HTTP_DEADLINE_MS: "9000", CLERK_DEADLINE_MS: "9000" }, api).providers.clerk.deadlineMs,
  ).toBe(9000);
});

test.each([
  ["HTTP_MAX_ATTEMPTS=2 below the Render and Infisical attempts", { HTTP_MAX_ATTEMPTS: "2" }],
  ["an R2 deadline within a shorter HTTP deadline", { HTTP_DEADLINE_MS: "4000", R2_DEADLINE_MS: "3000" }],
  ["an Infisical deadline above the HTTP deadline", { INFISICAL_DEADLINE_MS: "20000" }],
])("checks only the providers the API calls: accepts %s", (_label, env) => {
  expect(parseOutboundEnv(env, api).http).toEqual(limitsFor("http", parseLimitsEnv(env)));
});

test.each([
  ["CLERK_DEADLINE_MS", api, { CLERK_DEADLINE_MS: "9000" }, "HTTP_DEADLINE_MS"],
  ["R2_DEADLINE_MS", ["r2"], { R2_DEADLINE_MS: "4000", HTTP_DEADLINE_MS: "3000" }, "HTTP_DEADLINE_MS"],
  ["CLERK_MAX_ATTEMPTS", api, { CLERK_MAX_ATTEMPTS: "2", HTTP_MAX_ATTEMPTS: "1" }, "HTTP_MAX_ATTEMPTS"],
  ["RENDER_MAX_ATTEMPTS", secretSync, { HTTP_MAX_ATTEMPTS: "2" }, "HTTP_MAX_ATTEMPTS"],
  ["INFISICAL_DEADLINE_MS", secretSync, { INFISICAL_DEADLINE_MS: "20000" }, "HTTP_DEADLINE_MS"],
  ["UPSTASH_DEADLINE_MS", ["upstash"], { HTTP_DEADLINE_MS: "400" }, "HTTP_DEADLINE_MS"],
] as const)(
  "rejects %s above the process HTTP budget instead of clamping it",
  (providerVariable, called, env, httpVariable) => {
    const failure = (() => {
      try {
        return parseOutboundEnv(env, called);
      } catch (error) {
        return error;
      }
    })();
    expect(failure).toBeInstanceOf(ProviderBudgetError);
    expect(failure).toMatchObject({
      code: "PROVIDER_BUDGET_EXCEEDS_HTTP_BUDGET",
      providerVariable,
      httpVariable,
      message: `Invalid ${providerVariable}. It must not exceed ${httpVariable}, the process HTTP budget.`,
    });
  },
);
