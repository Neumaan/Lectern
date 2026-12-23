import { createDatabase, parseAppDatabaseEnv, type Database, type DatabaseReadiness } from "@acme/db";
import { expect, test } from "vitest";
import { createApi } from "./index.ts";

function stubDatabase(readiness: DatabaseReadiness) {
  let closed = 0;
  const database: Database = {
    checkReadiness: () => Promise.resolve(readiness),
    withTenant: () => Promise.reject(new Error("Unexpected tenant access")),
    close() {
      closed += 1;
      return Promise.resolve();
    },
  };
  return { database, closedCount: () => closed };
}

test("keeps liveness and workspace bootstrap working with a real database pointing at absent Postgres", async () => {
  const database = createDatabase({
    ...parseAppDatabaseEnv({ APP_PROFILE: "local" }),
    appUrl: "postgresql://slides_app:unused@127.0.0.1:1/slides_local",
    connectTimeoutMs: 500,
  });
  const api = createApi(undefined, { database });
  try {
    await api.ready();
    const liveness = await api.inject({ method: "GET", url: "/healthz" });
    expect(liveness.statusCode).toBe(200);
    expect(liveness.json()).toEqual({ status: "ok" });

    const readiness = await api.inject({ method: "GET", url: "/readyz" });
    expect(readiness.statusCode).toBe(503);
    expect(readiness.json()).toEqual({ status: "unavailable", reason: "CONNECTION_FAILED" });

    const bootstrap = await api.inject({
      method: "POST",
      url: "/rpc/workspace/bootstrap",
      headers: { origin: "http://127.0.0.1:5173", "content-type": "application/json" },
      payload: { json: {} },
    });
    expect(bootstrap.statusCode).toBe(200);
    expect(bootstrap.json()).toMatchObject({ json: { appName: "Lectern" } });
  } finally {
    await api.close();
  }
});

test("reports ready when the database responds and closes the owned pool on shutdown", async () => {
  const { database, closedCount } = stubDatabase({ status: "ready" });
  const api = createApi(undefined, { database });
  const readiness = await api.inject({ method: "GET", url: "/readyz" });
  expect(readiness.statusCode).toBe(200);
  expect(readiness.json()).toEqual({ status: "ready" });
  await api.close();
  expect(closedCount()).toBe(1);
});

test("rejects invalid production app settings without exposing credentials", () => {
  const secret = "super-secret-password";
  let captured: unknown;
  try {
    parseAppDatabaseEnv({
      APP_PROFILE: "production",
      APP_DATABASE_URL: `not-a-url:${secret}`,
    });
  } catch (error) {
    captured = error;
  }
  expect(captured).toMatchObject({ code: "VALIDATION_ERROR", fields: ["APP_DATABASE_URL"] });
  expect(JSON.stringify(captured)).not.toContain(secret);
});

test("accepts bounded local settings without requiring migration URL", () => {
  const settings = parseAppDatabaseEnv({ APP_PROFILE: "local" });
  expect(settings.connectTimeoutMs).toBe(3_000);
  expect(settings.statementTimeoutMs).toBe(5_000);
  expect(settings.appUrl).toContain("slides_local");
});
