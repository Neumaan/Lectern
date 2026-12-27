import { expect, test } from "vitest";
import { defaultProviders, parseProvidersEnv } from "../../index.ts";

test("declares each provider's endpoint and call budget", () => {
  expect(defaultProviders).toEqual({
    clerk: { apiBaseUrl: "https://api.clerk.com/v1", deadlineMs: 1500, maxAttempts: 1 },
    r2: { deadlineMs: 5000, maxAttempts: 1 },
    render: { apiBaseUrl: "https://api.render.com/v1", deadlineMs: 5000, maxAttempts: 3 },
    infisical: { apiBaseUrl: "https://app.infisical.com/api", deadlineMs: 5000, maxAttempts: 3 },
    keepAwake: { deadlineMs: 10_000, maxAttempts: 1 },
  });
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
