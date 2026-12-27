import { defaultLimits, limitsFor } from "@acme/config";
import { afterEach, expect, test } from "vitest";
import { createLocalHttpServerHarness } from "../../tests/fakes/local-http-server.ts";
import { createFakeSecretProviders } from "../../tests/fakes/secret-providers.ts";
import { createInfisicalSource, createRenderEnv, ProviderFailure } from "./secret-providers.ts";

const identity = { clientId: "identity-client", clientSecret: "identity-client-secret" };
const fake = createFakeSecretProviders({
  identity,
  project: { id: "project-1", environment: "staging", secretPath: "/" },
  secrets: {
    READINESS_TOKEN: { value: "synthetic-readiness", updatedAt: "2026-12-01T00:00:00.000Z" },
    CLERK_SECRET_KEY: { value: "synthetic-clerk", updatedAt: "2026-09-01T00:00:00.000Z" },
  },
  imports: [
    {
      environment: "shared",
      secretPath: "/",
      secrets: { CLERK_SECRET_KEY: "synthetic-imported-clerk", CLERK_JWT_KEY: "synthetic-imported-jwt" },
    },
  ],
  render: { apiKey: "render-api-key", serviceId: "srv-staging", env: { A: "1", B: "2", C: "3" }, pageSize: 2 },
});
// Answers every request with `body` after 300 ms.
const slow = createLocalHttpServerHarness();
const startSlow = (body: object) =>
  slow.start((_req, res) => {
    setTimeout(() => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body)), 300);
  });
afterEach(async () => {
  await fake.close();
  await slow.close();
});

const budget = { deadlineMs: 1_000, maxAttempts: 1, http: limitsFor("http", defaultLimits) };

function infisical(origin: string, clientSecret = identity.clientSecret, deadlineMs = budget.deadlineMs) {
  return createInfisicalSource({
    baseUrl: `${origin}/infisical`,
    ...identity,
    clientSecret,
    projectId: "project-1",
    environment: "staging",
    secretPath: "/",
    ...budget,
    deadlineMs,
  });
}

const render = (origin: string, apiKey = "render-api-key", deadlineMs = budget.deadlineMs) =>
  createRenderEnv({
    baseUrl: `${origin}/render`,
    apiKey,
    serviceId: "srv-staging",
    ...budget,
    deadlineMs,
    pageSize: 2,
  });

test("lists Infisical names and update times without values, and reads only requested values", async () => {
  const source = infisical(await fake.start());
  const listed = await source.list();
  expect(listed).toEqual([
    { name: "READINESS_TOKEN", updatedAt: "2026-12-01T00:00:00.000Z" },
    { name: "CLERK_SECRET_KEY", updatedAt: "2026-09-01T00:00:00.000Z" },
    { name: "CLERK_JWT_KEY" },
  ]);
  expect(JSON.stringify(listed)).not.toContain("synthetic");
  expect([...(await source.values(["READINESS_TOKEN"])).entries()]).toEqual([
    ["READINESS_TOKEN", "synthetic-readiness"],
  ]);
  expect(fake.requests.filter(({ path }) => path.endsWith("/login"))).toHaveLength(1);
});

test("reads an imported secret, and a secret of the environment itself overrides an imported one", async () => {
  const values = await infisical(await fake.start()).values(["CLERK_SECRET_KEY", "CLERK_JWT_KEY"]);
  expect(Object.fromEntries(values)).toEqual({
    CLERK_SECRET_KEY: "synthetic-clerk",
    CLERK_JWT_KEY: "synthetic-imported-jwt",
  });
});

test("refuses to pick between two imports of one name", async () => {
  const twoImports = createFakeSecretProviders({
    identity,
    project: { id: "project-1", environment: "staging", secretPath: "/" },
    secrets: {},
    imports: [
      { environment: "shared", secretPath: "/", secrets: { CLERK_JWT_KEY: "synthetic-first" } },
      { environment: "shared", secretPath: "/clerk", secrets: { CLERK_JWT_KEY: "synthetic-second" } },
    ],
    render: { apiKey: "render-api-key", serviceId: "srv-staging", env: {}, pageSize: 2 },
  });
  try {
    const source = infisical(await twoImports.start());
    expect(await source.list()).toEqual([{ name: "CLERK_JWT_KEY" }]);
    const failure = await source.values(["CLERK_JWT_KEY"]).catch((error: unknown) => error);
    expect(failure instanceof ProviderFailure && failure.message).toBe("infisical-read failed: AmbiguousImport");
  } finally {
    await twoImports.close();
  }
});

test("reports a failed login by step and type without the credential", async () => {
  const failure = await infisical(await fake.start(), "wrong-secret")
    .list()
    .catch((error: unknown) => error);
  expect(failure).toBeInstanceOf(ProviderFailure);
  expect(failure instanceof ProviderFailure && [failure.step, failure.message]).toEqual([
    "infisical-login",
    "infisical-login failed: UpstreamFailure",
  ]);
});

test("pages through every Render variable name and sets one by key", async () => {
  const env = render(await fake.start());
  expect(await env.names()).toEqual(["A", "B", "C"]);
  await env.write("READINESS_TOKEN", "synthetic-readiness");
  expect(fake.renderEnv.get("READINESS_TOKEN")).toBe("synthetic-readiness");
  expect(fake.requests.slice(-3).map(({ method, status }) => `${method} ${status}`)).toEqual([
    "GET 200",
    "GET 200",
    "PUT 200",
  ]);
});

test("refuses a Render key without access", async () => {
  const failure = await render(await fake.start(), "other-key")
    .names()
    .catch((error: unknown) => error);
  expect(failure instanceof ProviderFailure && failure.step).toBe("render-list");
});

// The process HTTP deadline is 8 s, so only the provider deadline can stop these 300 ms answers.
test("gives up on the Infisical sign-in at the Infisical deadline", async () => {
  const origin = await startSlow({ accessToken: "slow-token", secrets: [], imports: [] });
  const failure = await infisical(origin, identity.clientSecret, 50)
    .list()
    .catch((error: unknown) => error);
  expect(failure instanceof ProviderFailure && failure.message).toBe("infisical-login failed: TimeoutFailure");
});

test("gives up on a Render write at the Render deadline", async () => {
  const failure = await render(await startSlow({ key: "READINESS_TOKEN" }), "render-api-key", 50)
    .write("READINESS_TOKEN", "synthetic-readiness")
    .catch((error: unknown) => error);
  expect(failure instanceof ProviderFailure && failure.message).toBe("render-write failed: TimeoutFailure");
});
