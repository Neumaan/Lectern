import { expect, test } from "vitest";
import {
  artifactTypeKeySchema,
  defaultProductSettings,
  httpOriginSchema,
  httpUrlSchema,
  parseApiEnv,
  parseProductSettingsEnv,
  parseSiteEnv,
  parseWebEnv,
  portSchema,
  productSettingsSchema,
  resolveProfile,
} from "../../index.ts";

test("uses exact default product settings", () => {
  expect(defaultProductSettings).toEqual({
    appName: "Lectern",
    artifactTypes: [{ key: "slides", label: "Slides", available: true }],
  });
  expect(parseProductSettingsEnv({ APP_PROFILE: "local" })).toEqual({
    appName: "Lectern",
    artifactTypes: [{ key: "slides", label: "Slides", available: true }],
  });
  expect(() => parseProductSettingsEnv({})).toThrow(
    "Invalid PRODUCT_SETTINGS_JSON. Required in production profile.",
  );
});

test("validates decimal ports with anchored digits and range boundaries", () => {
  expect(portSchema.parse("1")).toBe(1);
  expect(portSchema.parse("65535")).toBe(65535);
  for (const invalid of ["0", "65536", "8080abc", "abc8080", "", "-1", "12.5"]) {
    expect(portSchema.safeParse(invalid).success).toBe(false);
  }
});

test("validates HTTP URLs with an exact protocol match", () => {
  expect(httpUrlSchema.safeParse("http://example.com").success).toBe(true);
  expect(httpUrlSchema.safeParse("https://example.com/path").success).toBe(true);
  for (const invalid of ["ftp://example.com", "httpx://example.com", "xhttp://example.com", "not-a-url"]) {
    expect(httpUrlSchema.safeParse(invalid).success).toBe(false);
  }
});

test("restricts origins to bare HTTP origins without credentials, search or hash", () => {
  expect(httpOriginSchema.parse("https://example.com/")).toBe("https://example.com");
  expect(httpOriginSchema.parse("http://127.0.0.1:5173")).toBe("http://127.0.0.1:5173");
  for (const invalid of [
    "https://example.com/path",
    "https://example.com/?q=1",
    "https://example.com/#hash",
    "https://user@example.com",
    "https://user:pass@example.com",
    "ftp://example.com",
  ]) {
    expect(httpOriginSchema.safeParse(invalid).success).toBe(false);
  }
});

test("validates artifact type keys strictly from lowercase start to end", () => {
  expect(artifactTypeKeySchema.parse("slides")).toBe("slides");
  expect(artifactTypeKeySchema.parse("a-b1")).toBe("a-b1");
  for (const invalid of ["Slides", "1slides", "slides_one", "a b", "", "slides!"]) {
    expect(artifactTypeKeySchema.safeParse(invalid).success).toBe(false);
  }
});

test("allows multiple unique artifact types and rejects empty or duplicate lists", () => {
  const types = [
    { key: "slides", label: "Slides", available: true },
    { key: "docs", label: "Docs", available: false },
  ];
  expect(productSettingsSchema.safeParse({ appName: "Lectern", artifactTypes: types }).success).toBe(true);
  expect(productSettingsSchema.safeParse({ appName: "Lectern", artifactTypes: [] }).success).toBe(false);
  const duplicate = productSettingsSchema.safeParse({ appName: "Lectern", artifactTypes: [types[0], types[0]] });
  expect(duplicate.success).toBe(false);
  expect(duplicate.error?.issues.map((issue) => issue.message)).toEqual(["Artifact type keys must be unique."]);
});

test("throws exact profile and product settings parsing messages", () => {
  expect(() => resolveProfile({ APP_PROFILE: "staging" })).toThrow(
    "Invalid APP_PROFILE. Supply local or production.",
  );
  expect(() => parseProductSettingsEnv({ PRODUCT_SETTINGS_JSON: "{secret" })).toThrow(
    "Invalid PRODUCT_SETTINGS_JSON. Supply valid JSON.",
  );
  expect(() => parseProductSettingsEnv({ PRODUCT_SETTINGS_JSON: "{}" })).toThrow(
    "Invalid PRODUCT_SETTINGS_JSON. Supply a non-empty appName and unique artifactTypes.",
  );
});

test("resolves local and production API environments with exact validation messages", () => {
  expect(parseApiEnv({ APP_PROFILE: "local", HOST: "127.0.0.2", PORT: "4001" })).toEqual({
    profile: "local",
    host: "127.0.0.2",
    port: 4001,
    workspaceOrigin: "http://workspace.localhost:5173",
    productSettings: defaultProductSettings,
  });
  expect(
    parseApiEnv({
      PORT: "4000",
      HOST: "api.internal",
      WORKSPACE_ORIGIN: "https://app.lectern.example/",
      PRODUCT_SETTINGS_JSON: JSON.stringify(defaultProductSettings),
    }),
  ).toEqual({
    profile: "production",
    host: "api.internal",
    port: 4000,
    workspaceOrigin: "https://app.lectern.example",
    productSettings: defaultProductSettings,
  });
  expect(() => parseApiEnv({ APP_PROFILE: "local", PORT: "80x" })).toThrow(
    "Invalid PORT. Supply a decimal port from 1 to 65535.",
  );
  expect(() => parseApiEnv({ APP_PROFILE: "local", HOST: "" })).toThrow("Invalid HOST. Supply a non-empty host.");
  expect(() => parseApiEnv({ APP_PROFILE: "local", WORKSPACE_ORIGIN: "ftp://bad.example" })).toThrow(
    "Invalid WORKSPACE_ORIGIN. Must be an HTTP or HTTPS origin.",
  );
  expect(() => parseApiEnv({ PORT: "3000" })).toThrow("Invalid WORKSPACE_ORIGIN. Required in production profile.");
  expect(() => parseApiEnv({ APP_PROFILE: "production" })).toThrow(
    "Invalid PORT. Required in production profile.",
  );
});

test("resolves site environments with exact defaults and validation messages", () => {
  expect(parseSiteEnv({ APP_PROFILE: "local" })).toEqual({
    profile: "local",
    siteOrigin: "http://site.workspace.localhost:4321",
    workspaceUrl: "http://workspace.localhost:5173/app",
    productSettings: defaultProductSettings,
  });
  expect(
    parseSiteEnv({
      PUBLIC_SITE_ORIGIN: "https://site.example",
      PUBLIC_WORKSPACE_URL: "https://app.example/app",
      PRODUCT_SETTINGS_JSON: JSON.stringify(defaultProductSettings),
    }),
  ).toEqual({
    profile: "production",
    siteOrigin: "https://site.example",
    workspaceUrl: "https://app.example/app",
    productSettings: defaultProductSettings,
  });
  expect(() => parseSiteEnv({ APP_PROFILE: "local", PUBLIC_SITE_ORIGIN: "ftp://bad.example" })).toThrow(
    "Invalid PUBLIC_SITE_ORIGIN. Must be an HTTP or HTTPS URL.",
  );
  expect(() => parseSiteEnv({ APP_PROFILE: "local", PUBLIC_WORKSPACE_URL: "ftp://bad.example" })).toThrow(
    "Invalid PUBLIC_WORKSPACE_URL. Must be an HTTP or HTTPS URL.",
  );
  expect(() => parseSiteEnv({ PUBLIC_SITE_ORIGIN: "https://site.example" })).toThrow(
    "Invalid PUBLIC_WORKSPACE_URL. Required in production profile.",
  );
  expect(() => parseSiteEnv({ PUBLIC_WORKSPACE_URL: "https://app.example" })).toThrow(
    "Invalid PUBLIC_SITE_ORIGIN. Required in production profile.",
  );
});

test("resolves web environments with exact local defaults and validation messages", () => {
  expect(parseWebEnv({ APP_PROFILE: "local" })).toEqual({
    profile: "local",
    publicSiteOrigin: "http://site.workspace.localhost:4321",
    apiOrigin: "http://127.0.0.1:3000",
    clerkPublishableKey: `pk_test_${btoa("clerk.lectern.test$")}`,
  });
  expect(
    parseWebEnv({
      APP_PROFILE: "local",
      VITE_PUBLIC_SITE_ORIGIN: "https://site.example/",
      VITE_API_ORIGIN: "https://api.example/",
    }),
  ).toEqual({
    profile: "local",
    publicSiteOrigin: "https://site.example",
    apiOrigin: "https://api.example",
    clerkPublishableKey: `pk_test_${btoa("clerk.lectern.test$")}`,
  });
  expect(() => parseWebEnv({ APP_PROFILE: "local", VITE_PUBLIC_SITE_ORIGIN: "ftp://bad.example" })).toThrow(
    "Invalid VITE_PUBLIC_SITE_ORIGIN. Must be an HTTP or HTTPS origin.",
  );
  expect(() => parseWebEnv({ VITE_API_ORIGIN: "https://api.example" })).toThrow(
    "Invalid VITE_PUBLIC_SITE_ORIGIN. Required in production profile.",
  );
  expect(() => parseWebEnv({ VITE_PUBLIC_SITE_ORIGIN: "https://site.example" })).toThrow(
    "Invalid VITE_API_ORIGIN. Required in production profile.",
  );
  expect(() =>
    parseWebEnv({ VITE_PUBLIC_SITE_ORIGIN: "ftp://bad.example", VITE_API_ORIGIN: "https://api.example" }),
  ).toThrow("Invalid VITE_PUBLIC_SITE_ORIGIN. Must be an HTTP or HTTPS origin.");
  expect(() =>
    parseWebEnv({ VITE_PUBLIC_SITE_ORIGIN: "https://site.example", VITE_API_ORIGIN: "https://api.example" }),
  ).toThrow("Invalid VITE_CLERK_PUBLISHABLE_KEY. Required in production profile.");
});

test("accepts an optional non-empty terms and privacy version and publishes none by default", () => {
  expect(defaultProductSettings.termsVersion).toBeUndefined();
  const withTerms = productSettingsSchema.parse({ ...defaultProductSettings, termsVersion: " 2027-01 " });
  expect(withTerms.termsVersion).toBe("2027-01");
  for (const termsVersion of ["", "   ", "x".repeat(65), 1]) {
    expect(productSettingsSchema.safeParse({ ...defaultProductSettings, termsVersion }).success).toBe(false);
  }
});
