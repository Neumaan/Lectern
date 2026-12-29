import { privateRpcPrefix, staffConsoleAccessPath } from "@acme/api-contract";
import {
  SETTINGS_SCHEMA_VERSION,
  defaultProductSettings,
  localOrigins,
  projectPublicContent,
  projectPublicFeatures,
  projectPublicLocalization,
  projectPublicTheme,
  publicBrandingPath,
  publicContentPath,
  publicFeaturesPath,
  publicLocalizationPath,
  releaseIdentityHeader,
  type ProductSettings,
} from "@acme/config";
import { os } from "@orpc/server";
import Fastify from "fastify";
import { expect, onTestFinished, test } from "vitest";
import { sendSanitizedFastifyError } from "./error-handler.ts";
import {
  createPublicRequestHook,
  createPublicRpcHandler,
  publicSitePaths,
  registerPublicRoutes,
} from "./public-routes.ts";
import { createMemoryPublicSettingsStore } from "./public-settings-store.ts";

const siteOrigin = "https://site.example.test";
const workspaceOrigin = "https://workspace.example.test";
const release = "cd".repeat(20);
const privatePath = `${privateRpcPrefix}/account/probe`;
const settings: ProductSettings = {
  ...defaultProductSettings,
  appName: "Lectern Direct",
  artifactTypes: [
    { key: "slides", label: "Presentations", available: true },
    { key: "sheets", label: "Sheets", available: false },
  ],
};

type HookOptions = Partial<Pick<Parameters<typeof createPublicRequestHook>[0], "siteOrigin" | "workspaceOrigin">>;

function createPublicApi(options: HookOptions & { release?: string } = {}) {
  const store = createMemoryPublicSettingsStore(settings);
  const api = Fastify();
  api.setErrorHandler((error, request, reply) => sendSanitizedFastifyError(error, request.id, request.log, reply));
  const handler = createPublicRpcHandler(store, { probe: { echo: os.handler(() => ({ echoed: "probe" })) } });
  api.addHook(
    "onRequest",
    createPublicRequestHook({ ...options, noStorePaths: new Set(["/items/:id"]), handler }),
  );
  registerPublicRoutes(api, store);
  for (const path of ["/items/:id", "/plain", staffConsoleAccessPath]) api.get(path, () => ({ path }));
  api.post(privatePath, () => ({ path: privatePath }));
  onTestFinished(() => api.close());
  const get = (url: string, origin?: string) =>
    api.inject({ method: "GET", url, ...(origin === undefined ? {} : { headers: { origin } }) });
  return { api, store, get };
}

test("serves the four public site documents from the settings the store holds on each request", async () => {
  expect([...publicSitePaths]).toEqual([
    publicBrandingPath,
    publicContentPath,
    publicFeaturesPath,
    publicLocalizationPath,
  ]);
  const { get, store } = createPublicApi();
  expect((await get(publicBrandingPath)).json()).toMatchObject({ appName: "Lectern Direct" });
  expect((await get(publicContentPath)).json()).toEqual(projectPublicContent(settings));
  expect((await get(publicFeaturesPath)).json()).toEqual(projectPublicFeatures(settings));
  expect((await get(publicLocalizationPath)).json()).toEqual(projectPublicLocalization(settings));
  const renamed = { ...settings, appName: "Renamed Lectern" };
  await store.deliver({
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    settingsVersion: 1,
    settings: renamed,
    publishedAt: "2026-12-28T10:00:00.000Z",
  });
  expect((await get(publicBrandingPath)).json()).toMatchObject({ appName: "Renamed Lectern" });
  expect((await get("/rpc/workspace/bootstrap")).json()).toEqual({
    json: { appName: "Renamed Lectern", artifactTypes: [{ key: "slides", label: "Presentations" }] },
  });
});

test("tells search engines not to index any API answer, a refusal and a missing path included", async () => {
  const { get } = createPublicApi({ siteOrigin, workspaceOrigin });
  const answers = [
    await get(publicBrandingPath, siteOrigin),
    await get("/plain", siteOrigin),
    await get("/missing"),
  ];
  expect(answers.map((answer) => [answer.statusCode, answer.headers["x-robots-tag"]])).toEqual([
    [200, "noindex, nofollow"],
    [403, "noindex, nofollow"],
    [404, "noindex, nofollow"],
  ]);
});

test("allows the site origin on public site paths and the workspace origin everywhere else", async () => {
  const { get } = createPublicApi({ siteOrigin, workspaceOrigin });
  const outcome = async (url: string, origin: string) => {
    const response = await get(url, origin);
    return [response.statusCode, response.headers["access-control-allow-origin"]];
  };
  expect(await outcome(publicContentPath, siteOrigin)).toEqual([200, siteOrigin]);
  expect(await outcome(publicContentPath, workspaceOrigin)).toEqual([403, undefined]);
  expect(await outcome("/plain", workspaceOrigin)).toEqual([200, workspaceOrigin]);
  expect(await outcome("/plain", siteOrigin)).toEqual([403, undefined]);
  expect(await outcome(staffConsoleAccessPath, workspaceOrigin)).toEqual([403, undefined]);
  expect(await outcome(`${staffConsoleAccessPath}?next=1`, workspaceOrigin)).toEqual([403, undefined]);
  expect((await get("/plain")).headers["access-control-allow-origin"]).toBe(undefined);
});

test("defaults the site origin to the workspace origin, and that to the local workspace origin", async () => {
  const configured = createPublicApi({ workspaceOrigin });
  expect((await configured.get(publicBrandingPath, workspaceOrigin)).statusCode).toBe(200);
  expect((await configured.get(publicBrandingPath, localOrigins.workspace)).statusCode).toBe(403);
  const local = createPublicApi();
  expect((await local.get(publicBrandingPath, localOrigins.workspace)).statusCode).toBe(200);
  expect((await local.get("/plain", localOrigins.workspace)).statusCode).toBe(200);
  expect((await local.get("/plain", workspaceOrigin)).statusCode).toBe(403);
});

test("refuses every browser origin on private paths and marks them no-store", async () => {
  const { api } = createPublicApi({ workspaceOrigin });
  const send = (headers: Record<string, string>) => api.inject({ method: "POST", url: privatePath, headers });
  for (const origin of [workspaceOrigin, siteOrigin, "null"]) {
    const refused = await send({ origin });
    expect([refused.statusCode, refused.headers["cache-control"]]).toEqual([403, "no-store"]);
  }
  const server = await send({});
  expect([server.statusCode, server.headers["cache-control"], server.json()]).toEqual([
    200,
    "no-store",
    { path: privatePath },
  ]);
});

test("adds the release identity when set and no-store on configured route patterns only", async () => {
  const released = createPublicApi({ release });
  const item = await released.get("/items/42?view=full");
  expect([item.headers[releaseIdentityHeader], item.headers["cache-control"], item.json()]).toEqual([
    release,
    "no-store",
    { path: "/items/:id" },
  ]);
  const plain = await released.get("/plain");
  expect([plain.headers[releaseIdentityHeader], plain.headers["cache-control"]]).toEqual([release, undefined]);
  const unreleased = await createPublicApi().get("/items/7");
  expect([unreleased.headers[releaseIdentityHeader], unreleased.headers["cache-control"]]).toEqual([
    undefined,
    "no-store",
  ]);
});

test("answers workspace and extra RPC procedures and leaves unknown RPC paths to the router", async () => {
  const { api, get } = createPublicApi();
  const theme = await get("/rpc/workspace/theme");
  expect([theme.statusCode, theme.json()]).toEqual([200, { json: projectPublicTheme(settings) }]);
  const probe = await api.inject({ method: "POST", url: "/rpc/probe/echo", payload: {} });
  expect([probe.statusCode, probe.json()]).toEqual([200, { json: { echoed: "probe" } }]);
  const unknown = await api.inject({ method: "POST", url: "/rpc/probe/missing", payload: {} });
  expect([unknown.statusCode, unknown.json()]).toEqual([404, expect.objectContaining({ error: "Not Found" })]);
});
