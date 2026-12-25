import { expect, test } from "vitest";
import { defaultProductSettings, parseApiEnv, parseSiteEnv, parseWebEnv, resolveProfile } from "../../index.ts";

test.each([
  ["local", "local"],
  ["ci", "production"],
  ["staging", "production"],
  ["production", "production"],
] as const)("%s chooses the %s runtime profile", (environment, profile) => {
  expect(resolveProfile({ APP_ENVIRONMENT: environment })).toBe(profile);
});

test("rejects inconsistent profile and environment settings without echoing inputs", () => {
  expect(() => resolveProfile({ APP_ENVIRONMENT: "staging", APP_PROFILE: "local" })).toThrow(
    "Invalid APP_PROFILE",
  );
  const unknown = "private-environment-value";
  expect(() => resolveProfile({ APP_ENVIRONMENT: unknown })).toThrow("Invalid APP_ENVIRONMENT");
  expect(() => resolveProfile({ APP_ENVIRONMENT: unknown })).not.toThrow(unknown);
});

test("rejects insecure staging URLs at each app configuration boundary", () => {
  const deployment = { APP_ENVIRONMENT: "staging", PRODUCT_SETTINGS_JSON: JSON.stringify(defaultProductSettings) };
  expect(() => parseApiEnv({ ...deployment, PORT: "3001", WORKSPACE_ORIGIN: "http://app.example.test" })).toThrow(
    "Invalid WORKSPACE_ORIGIN",
  );
  expect(() =>
    parseSiteEnv({
      ...deployment,
      PUBLIC_SITE_ORIGIN: "https://site.example.test",
      PUBLIC_WORKSPACE_URL: "http://app.example.test/app",
    }),
  ).toThrow("Invalid PUBLIC_WORKSPACE_URL");
  expect(() =>
    parseWebEnv({
      ...deployment,
      VITE_PUBLIC_SITE_ORIGIN: "https://site.example.test",
      VITE_API_ORIGIN: "http://api.example.test",
    }),
  ).toThrow("Invalid VITE_API_ORIGIN");
});

test("the browser build gets the offline Clerk key locally and a real publishable key when hosted", () => {
  const offline = parseWebEnv({ APP_PROFILE: "local" }).clerkPublishableKey;
  expect(offline).toBe(`pk_test_${btoa("clerk.lectern.test$")}`);
  const hosted = {
    APP_ENVIRONMENT: "staging",
    VITE_PUBLIC_SITE_ORIGIN: "https://site.example.test",
    VITE_API_ORIGIN: "https://api.example.test",
  };
  const stagingKey = `pk_test_${btoa("clerk.staging.example.test$")}`;
  expect(parseWebEnv({ ...hosted, VITE_CLERK_PUBLISHABLE_KEY: stagingKey }).clerkPublishableKey).toBe(stagingKey);
  for (const key of [undefined, offline, "sk_test_secret", `pk_test_${btoa("clerk.example.test")}`]) {
    expect(() => parseWebEnv({ ...hosted, VITE_CLERK_PUBLISHABLE_KEY: key })).toThrow(
      "Invalid VITE_CLERK_PUBLISHABLE_KEY",
    );
  }
  expect(() => parseWebEnv({ ...hosted, VITE_CLERK_PUBLISHABLE_KEY: "sk_test_secret" })).not.toThrow("sk_test");
});
