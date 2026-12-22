import { defaultProductSettings } from "@acme/config";
import { expect, test } from "vitest";
import { loadApiEnv } from "./env.ts";

test("loads local API and database settings using the resolved profile", () => {
  const loaded = loadApiEnv({ APP_PROFILE: "local" });
  expect(loaded.api.profile).toBe("local");
  expect(loaded.database.profile).toBe("local");
  expect(loaded.database.maxConnections).toBe(4);
});

test("loads production API settings without requiring privileged migration credentials", () => {
  const loaded = loadApiEnv({
    APP_PROFILE: "production",
    HOST: "0.0.0.0",
    PORT: "3001",
    WORKSPACE_ORIGIN: "https://app.example.test",
    PRODUCT_SETTINGS_JSON: JSON.stringify(defaultProductSettings),
    APP_DATABASE_URL: "postgresql://slides_app:secret@db.internal:5432/slides",
    DB_CONNECT_TIMEOUT_MS: "3000",
    DB_IDLE_TIMEOUT_MS: "10000",
    DB_STATEMENT_TIMEOUT_MS: "5000",
    DB_MAX_CONNECTIONS: "4",
  });
  expect(loaded.database.appUrl).toContain("slides_app");
  expect(loaded.database.maxConnections).toBe(4);
});

test("rejects invalid production database URLs without leaking secrets", () => {
  const secret = "hidden-token-value";
  const env = {
    APP_PROFILE: "production",
    HOST: "0.0.0.0",
    PORT: "3001",
    WORKSPACE_ORIGIN: "https://app.example.test",
    PRODUCT_SETTINGS_JSON: JSON.stringify(defaultProductSettings),
    APP_DATABASE_URL: `invalid:${secret}`,
  };
  expect(() => loadApiEnv(env)).toThrow(
    expect.objectContaining({
      code: "VALIDATION_ERROR",
      fields: ["APP_DATABASE_URL"],
    }),
  );
  expect(() => loadApiEnv(env)).not.toThrow(secret);
});
