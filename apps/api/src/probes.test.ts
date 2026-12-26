import { createDatabase, parseAppDatabaseEnv } from "@acme/db";
import { get, type IncomingHttpHeaders } from "node:http";
import { expect, test } from "vitest";
import { createPglitePoolHarness } from "../../../tests/fakes/pglite-pool.ts";
import { createStalledPostgres } from "../../../tests/fakes/stalled-postgres.ts";
import { createApi } from "./index.ts";

const readinessToken = "fixture-readiness-token-for-tests";
const authorization = `Bearer ${readinessToken}`;

function requestProbe(url: string, headers?: Record<string, string>) {
  return new Promise<{ status: number | undefined; headers: IncomingHttpHeaders; body: string }>(
    (resolve, reject) => {
      const options = { agent: false as const, headers, signal: AbortSignal.timeout(10_000) };
      get(url, options, (response) => {
        const chunks: string[] = [];
        response.setEncoding("utf8");
        response.on("data", (chunk: string) => chunks.push(chunk));
        response.on("error", reject);
        response.on("end", () => {
          resolve({ status: response.statusCode, headers: response.headers, body: chunks.join("") });
        });
      }).on("error", reject);
    },
  );
}

async function requestDuringDrain(url: string) {
  try {
    return (await requestProbe(`${url}/healthz`)).status;
  } catch (error) {
    if (error instanceof Error && "code" in error) return error.code;
    throw error;
  }
}

test("liveness and rejected readiness requests leave the database untouched", async () => {
  const endpoint = await createStalledPostgres("startup");
  const database = createDatabase({
    ...parseAppDatabaseEnv({ APP_PROFILE: "local" }),
    appUrl: endpoint.url,
    connectTimeoutMs: 200,
  });
  const api = createApi(undefined, { database, readinessToken });
  try {
    const url = await api.listen({ host: "127.0.0.1", port: 0 });
    const liveness = await api.inject("/healthz");
    expect(liveness.statusCode).toBe(200);
    expect(liveness.headers["cache-control"]).toBe("no-store");
    expect(liveness.json()).toEqual({ status: "ok" });

    for (const headers of [
      {},
      { authorization: `${authorization}0`, origin: "https://elsewhere.test" },
      { authorization: "Bearer incorrect" },
    ]) {
      const denied = await api.inject({ method: "GET", url: "/%72eadyz", headers });
      expect(denied.statusCode).toBe(404);
      expect(denied.headers["cache-control"]).toBe("no-store");
    }
    expect(endpoint.connectionCount()).toBe(0);

    const readiness = await requestProbe(`${url}/%72eadyz`, { authorization });
    expect(readiness.status).toBe(503);
    expect(readiness.headers["cache-control"]).toBe("no-store");
    expect(readiness.body).toBe('{"status":"unavailable"}');
    expect(endpoint.connectionCount()).toBe(1);
  } finally {
    await endpoint.close();
    await api.close();
  }
});

test("drains accepted HTTP work before closing the database and refuses new connections", async () => {
  const postgres = createPglitePoolHarness();
  const database = createDatabase(parseAppDatabaseEnv({ APP_PROFILE: "local" }), postgres.pool);
  const api = createApi(undefined, { database, readinessToken });
  const accepted = Promise.withResolvers<undefined>();
  const finish = Promise.withResolvers<undefined>();
  const draining = Promise.withResolvers<undefined>();
  api.addHook("preClose", (done) => {
    draining.resolve(undefined);
    done();
  });
  api.addHook("preHandler", async () => {
    accepted.resolve(undefined);
    await finish.promise;
  });
  try {
    const url = await api.listen({ host: "127.0.0.1", port: 0 });
    const request = requestProbe(`${url}/readyz`, { authorization, connection: "keep-alive" });
    await accepted.promise;
    const closed = api.close();
    try {
      await draining.promise;
      expect([503, "ECONNREFUSED", "ECONNRESET"]).toContain(await requestDuringDrain(url));
    } finally {
      finish.resolve(undefined);
    }
    const response = await request;
    expect(response.status).toBe(200);
    expect(response.headers["connection"]).toBe("close");
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.body).toBe('{"status":"ready"}');
    await closed;
    await expect(postgres.query("SELECT 1")).rejects.toThrow(/closed/u);
  } finally {
    await api.close();
  }
}, 30_000);

test("keeps readiness unavailable when no operator credential is configured", async () => {
  const api = createApi();
  try {
    const response = await api.inject({ method: "GET", url: "/readyz", headers: { authorization } });
    expect(response.statusCode).toBe(404);
    expect(response.headers["cache-control"]).toBe("no-store");
  } finally {
    await api.close();
  }
});

test("reports the release identity on liveness and every other response without database work", async () => {
  const endpoint = await createStalledPostgres("startup");
  const database = createDatabase({
    ...parseAppDatabaseEnv({ APP_PROFILE: "local" }),
    appUrl: endpoint.url,
    connectTimeoutMs: 200,
  });
  const release = "5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e";
  const api = createApi(undefined, { database, readinessToken, release });
  try {
    const liveness = await api.inject("/healthz");
    expect(liveness.statusCode).toBe(200);
    expect(liveness.headers["x-release-identity"]).toBe(release);
    const missing = await api.inject("/internal/config/history");
    expect(missing.statusCode).toBe(404);
    expect(missing.headers["x-release-identity"]).toBe(release);
    expect((await api.inject("/readyz")).headers["x-release-identity"]).toBe(release);
    expect(endpoint.connectionCount()).toBe(0);
  } finally {
    await endpoint.close();
    await api.close();
  }
});

test("omits the release identity when the build has none", async () => {
  const api = createApi();
  try {
    expect((await api.inject("/healthz")).headers["x-release-identity"]).toBeUndefined();
  } finally {
    await api.close();
  }
});
