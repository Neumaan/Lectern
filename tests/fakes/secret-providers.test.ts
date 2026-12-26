import { safeFetch } from "@acme/http";
import { afterEach, expect, test } from "vitest";
import { createFakeSecretProviders } from "./secret-providers.ts";

const fake = createFakeSecretProviders({
  identity: { clientId: "client", clientSecret: "client-secret" },
  project: { id: "project", environment: "staging", secretPath: "/" },
  secrets: { READINESS_TOKEN: { value: "synthetic", updatedAt: "2026-12-01T00:00:00.000Z" } },
  imports: [{ environment: "shared", secretPath: "/clerk", secrets: { CLERK_JWT_KEY: "synthetic-jwt" } }],
  render: { apiKey: "render-key", serviceId: "srv-fake", env: { A: "1", B: "2", C: "3" }, pageSize: 2 },
});
afterEach(() => fake.close());
const once = { deadlineMs: 1_000, maxAttempts: 1 } as const;

type Init = { method?: "POST" | "PUT"; json?: unknown; headers?: Record<string, string>; raw: true };

async function status(url: string, options: Init = { raw: true }): Promise<number> {
  const result = await safeFetch(url, { ...options, raw: true, ...once });
  if (result.isOk()) return result.value.status;
  // A failure without an HTTP response (timeout, network) has no status to compare.
  return result.error._tag === "UpstreamFailure" ? (result.error.status ?? 0) : 0;
}

const auth = { authorization: "Bearer fake-infisical-access-token" };
const list = (origin: string) => `${origin}/infisical/v4/secrets?projectId=project&secretPath=%2F&environment=`;

test("issues an Infisical token only to the identity and lists only the scoped environment", async () => {
  const origin = await fake.start();
  const login = `${origin}/infisical/v1/auth/universal-auth/login`;
  expect(
    await status(login, { method: "POST", json: { clientId: "client", clientSecret: "wrong" }, raw: true }),
  ).toBe(401);
  expect(
    await status(login, {
      method: "POST",
      json: { clientId: "client", clientSecret: "client-secret" },
      raw: true,
    }),
  ).toBe(200);
  expect(await status(`${list(origin)}production`, { headers: auth, raw: true })).toBe(403);
  expect(await status(`${list(origin)}staging`, { raw: true })).toBe(401);
  // The deprecated v3 route and its workspaceId parameter are not served.
  const legacy = `${origin}/infisical/v3/secrets/raw?workspaceId=project&secretPath=%2F&environment=staging`;
  expect(await status(legacy, { headers: auth, raw: true })).toBe(404);
});

// Imported secrets carry no createdAt or updatedAt in the v4 schema.
const expectedImport = {
  secretPath: "/clerk",
  environment: "shared",
  folderId: "fake-folder-1",
  secrets: [
    {
      id: "fake-import-1-1",
      _id: "fake-import-1-1",
      workspace: "project",
      environment: "shared",
      version: 1,
      type: "shared",
      secretKey: "CLERK_JWT_KEY",
      secretValue: "synthetic-jwt",
      secretComment: "",
      secretValueHidden: false,
    },
  ],
};

test("lists the scoped secrets and imports in the v4 response shape", async () => {
  const origin = await fake.start();
  const listed = await safeFetch(`${list(origin)}staging`, { headers: auth, raw: true, ...once });
  expect(listed.isOk() && JSON.parse(new TextDecoder().decode(listed.value.bytes))).toEqual({
    secrets: [
      {
        id: "fake-secret-1",
        _id: "fake-secret-1",
        workspace: "project",
        environment: "staging",
        version: 1,
        type: "shared",
        secretKey: "READINESS_TOKEN",
        secretValue: "synthetic",
        secretComment: "",
        secretValueHidden: false,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
    ],
    imports: [expectedImport],
  });
});

test("pages Render env vars by cursor and updates one key", async () => {
  const origin = await fake.start();
  const headers = { authorization: "Bearer render-key" };
  const base = `${origin}/render/services/srv-fake/env-vars`;
  const page = await safeFetch(`${base}?cursor=B`, { headers, raw: true, ...once });
  expect(page.isOk() && JSON.parse(new TextDecoder().decode(page.value.bytes))).toEqual([
    { envVar: { key: "C", value: "3" }, cursor: "C" },
  ]);
  expect(await status(`${base}/D`, { method: "PUT", json: { value: "4" }, headers, raw: true })).toBe(200);
  expect(fake.renderEnv.get("D")).toBe("4");
  expect(await status(base, { raw: true })).toBe(401);
  expect(fake.requests.slice(-3).map(({ method, status: code }) => `${method} ${code}`)).toEqual([
    "GET 200",
    "PUT 200",
    "GET 401",
  ]);
});
