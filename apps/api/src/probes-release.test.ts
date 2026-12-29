import { createDatabase, parseAppDatabaseEnv } from "@acme/db";
import { tenantIdSchema } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { createStalledPostgres } from "../../../tests/fakes/stalled-postgres.ts";
import { createApi } from "./index.ts";
import { loadOutboundBudgets } from "./outbound-budgets.ts";

const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000005");
const budgets = loadOutboundBudgets({});

test("reports the release identity on liveness and every other response without database work", async () => {
  const release = "5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e";
  const endpoint = await createStalledPostgres("startup");
  const database = createDatabase({
    ...parseAppDatabaseEnv({ APP_PROFILE: "local" }),
    appUrl: endpoint.url,
    connectTimeoutMs: 200,
  });
  const api = createApi(undefined, {
    database,
    release,
    staffAuthorization: { operationsTenantId, ...budgets.staffAuthorization },
  });
  onTestFinished(async () => {
    await Promise.all([endpoint.close(), api.close()]);
  });
  const [live, miss, ready] = await Promise.all([
    api.inject("/healthz"),
    api.inject("/internal/config/history"),
    api.inject("/readyz"),
  ]);
  expect([
    live.statusCode,
    live.headers["x-release-identity"],
    miss.statusCode,
    miss.headers["x-release-identity"],
    ready.headers["x-release-identity"],
    endpoint.connectionCount(),
  ]).toEqual([200, release, 404, release, release, 0]);
});

test("omits the release identity when the build has none", async () => {
  const api = createApi();
  onTestFinished(() => api.close());
  expect((await api.inject("/healthz")).headers["x-release-identity"]).toBeUndefined();
});
