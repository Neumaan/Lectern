import { expect, test } from "vitest";
import {
  defaultProductSettings,
  parseApiEnv,
  parseProductSettingsEnv,
  parseSiteEnv,
  parseWebEnv,
  projectPublicSettings,
  resolveProfile,
} from "../index.ts";

test("defaults to the production profile and accepts explicit local", () => {
  expect(resolveProfile({})).toBe("production");
  expect(resolveProfile({ APP_PROFILE: "local" })).toBe("local");
  expect(resolveProfile({ APP_PROFILE: "production" })).toBe("production");
  expect(() => resolveProfile({ APP_PROFILE: "staging" })).toThrow("APP_PROFILE");
  expect(() => resolveProfile({ APP_PROFILE: "secret-profile" })).not.toThrow("secret-profile");
});

test("projects only the app name and available artifact keys and labels", () => {
  const projected = projectPublicSettings({
    appName: "Lectern",
    artifactTypes: [
      { key: "slides", label: "Slides", available: true },
      { key: "docs", label: "Docs", available: false },
    ],
  });
  expect(projected).toEqual({
    appName: "Lectern",
    artifactTypes: [{ key: "slides", label: "Slides" }],
  });
});

test("validates PRODUCT_SETTINGS_JSON without echoing raw values", () => {
  expect(parseProductSettingsEnv({ APP_PROFILE: "local" })).toEqual(defaultProductSettings);
  expect(() => parseProductSettingsEnv({})).toThrow(
    "Invalid PRODUCT_SETTINGS_JSON. Required in production profile.",
  );
  const custom = parseProductSettingsEnv({
    PRODUCT_SETTINGS_JSON: JSON.stringify({
      appName: "Lectern QA",
      artifactTypes: [{ key: "slides", label: "Slides", available: true }],
    }),
  });
  expect(custom.appName).toBe("Lectern QA");
  expect(() => parseProductSettingsEnv({ PRODUCT_SETTINGS_JSON: "{secret-token" })).toThrow(
    "Invalid PRODUCT_SETTINGS_JSON. Supply valid JSON.",
  );
});

test("rejects duplicate artifact type keys in PRODUCT_SETTINGS_JSON", () => {
  const duplicate = JSON.stringify({
    appName: "Dup",
    artifactTypes: [
      { key: "slides", label: "Slides", available: true },
      { key: "slides", label: "Duplicate", available: true },
    ],
  });
  expect(() => parseProductSettingsEnv({ PRODUCT_SETTINGS_JSON: duplicate })).toThrow("PRODUCT_SETTINGS_JSON");
});

test("uses local-stack defaults in local profile and requires fields in production", () => {
  expect(parseApiEnv({ APP_PROFILE: "local" })).toEqual({
    profile: "local",
    host: "127.0.0.1",
    port: 3000,
    workspaceOrigin: "http://workspace.localhost:5173",
    productSettings: defaultProductSettings,
  });
  expect(() => parseApiEnv({})).toThrow("Invalid PORT. Required in production profile.");
  expect(() => parseApiEnv({ PORT: "3000" })).toThrow("Invalid WORKSPACE_ORIGIN. Required in production profile.");
  expect(() => parseApiEnv({ PORT: "4000", WORKSPACE_ORIGIN: "https://app.lectern.example/" })).toThrow(
    "Invalid PRODUCT_SETTINGS_JSON. Required in production profile.",
  );
  expect(
    parseApiEnv({
      PORT: "4000",
      WORKSPACE_ORIGIN: "https://app.lectern.example/",
      PRODUCT_SETTINGS_JSON: JSON.stringify(defaultProductSettings),
    }),
  ).toEqual({
    profile: "production",
    host: "0.0.0.0",
    port: 4000,
    workspaceOrigin: "https://app.lectern.example",
    productSettings: defaultProductSettings,
  });
});

test("rejects malformed origins and missing production URLs safely without leaking values", () => {
  expect(() => parseApiEnv({ APP_PROFILE: "local", WORKSPACE_ORIGIN: "https://user:pass@evil.example" })).toThrow(
    "Invalid WORKSPACE_ORIGIN. Must be an HTTP or HTTPS origin.",
  );
  expect(() => parseWebEnv({ VITE_API_ORIGIN: "ftp://bad.example" })).toThrow(
    "Invalid VITE_PUBLIC_SITE_ORIGIN. Required in production profile.",
  );
  expect(() => parseWebEnv({ APP_PROFILE: "local", VITE_API_ORIGIN: "ftp://bad.example" })).toThrow(
    "Invalid VITE_API_ORIGIN. Must be an HTTP or HTTPS origin.",
  );
  expect(() => parseSiteEnv({})).toThrow("Invalid PUBLIC_SITE_ORIGIN. Required in production profile.");
  expect(parseSiteEnv({ APP_PROFILE: "local" }).workspaceUrl).toBe("http://workspace.localhost:5173/app");
});
