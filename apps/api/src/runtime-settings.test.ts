import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SETTINGS_SCHEMA_VERSION, defaultLimits, limitsFor } from "@acme/config";
import { createDatabase, parseAppDatabaseEnv } from "@acme/db";
import { beforeAll, expect, test } from "vitest";
import { z } from "zod";
import { createApi } from "./index.ts";
import { initializePublicCopy } from "./public-settings-store.ts";

const settingsDelivery = limitsFor("settingsDelivery", defaultLimits);

async function withDurableApi(
  run: (ctx: { api: ReturnType<typeof createApi>; path: string; site: string }) => Promise<void>,
) {
  const folder = await mkdtemp(join(tmpdir(), "slides-runtime-settings-"));
  const path = join(folder, "public-copy.json");
  const site = "https://site.example";
  const api = createApi(undefined, { publicSettingsCopyFile: path, settingsDelivery, siteOrigin: site });
  try {
    await run({ api, path, site });
  } finally {
    await api.close();
    await rm(folder, { recursive: true, force: true });
  }
}

test("returns typed 503 when durable copy is missing or corrupt while liveness stays 200", async () => {
  await withDurableApi(async ({ api, path }) => {
    const missing = await api.inject({
      url: "/rpc/workspace/bootstrap",
      headers: { "x-request-id": "req-miss-1" },
    });
    expect(missing.statusCode).toBe(503);
    expect(JSON.stringify(missing.json())).toContain("req-miss-1");
    expect((await api.inject("/healthz")).statusCode).toBe(200);

    await writeFile(path, "{}");
    const corrupt = await api.inject({ url: "/public/branding", headers: { "x-request-id": "req-bad-1" } });
    expect([corrupt.statusCode, corrupt.json()]).toEqual([
      503,
      expect.objectContaining({ code: "SERVICE_UNAVAILABLE", requestId: "req-bad-1" }),
    ]);
    expect((await api.inject("/healthz")).statusCode).toBe(200);
  });
});

const updatedProduct = {
  appName: "Updated",
  artifactTypes: [{ key: "slides", label: "Decks", available: true }],
  navigation: { openWorkspaceLabel: "Launch app" },
};
const revisedEnvelope = {
  schemaVersion: SETTINGS_SCHEMA_VERSION,
  settingsVersion: 2,
  settings: { appName: "Revised", artifactTypes: [{ key: "slides", label: "Decks", available: false }] },
  publishedAt: "2026-12-23T11:05:00.000Z",
};

// Initialize and sync the real copy once. Each reader gets a private file so corruption
// and replacement in one test cannot affect another reader or a restarted API.
let initialCopy: string;
beforeAll(async () => {
  const folder = await mkdtemp(join(tmpdir(), "slides-settings-seed-"));
  const path = join(folder, "public-copy.json");
  try {
    await initializePublicCopy(path, updatedProduct, "2026-12-23T11:00:00.000Z");
    initialCopy = await readFile(path, "utf8");
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("serves branding, bootstrap, and content from durable copy with no-store headers", async () => {
  await withDurableApi(async ({ api, path, site }) => {
    await writeFile(path, initialCopy);
    const bootstrap = await api.inject("/rpc/workspace/bootstrap");
    expect(bootstrap.json()).toEqual({
      json: { appName: "Updated", artifactTypes: [{ key: "slides", label: "Decks" }] },
    });
    expect(bootstrap.headers["cache-control"]).toBe("no-store");

    const content = await api.inject({ url: "/public/content", headers: { origin: site } });
    expect([
      content.statusCode,
      content.headers["access-control-allow-origin"],
      content.headers["cache-control"],
    ]).toEqual([200, site, "no-store"]);
    expect(content.json()).toMatchObject({ navigation: { openWorkspaceLabel: "Launch app" } });

    await writeFile(path, JSON.stringify(revisedEnvelope));
    expect((await api.inject({ url: "/public/branding", headers: { origin: site } })).json()).toEqual({
      appName: "Revised",
      faviconUrl: "/favicon.png",
    });
    expect((await api.inject("/rpc/workspace/bootstrap")).json()).toEqual({
      json: { appName: "Revised", artifactTypes: [] },
    });
  });
});

test("serves features and localization from durable copy with no-store and CORS headers", async () => {
  await withDurableApi(async ({ api, path, site }) => {
    await writeFile(path, initialCopy);
    const features = await api.inject({ url: "/public/features", headers: { origin: site } });
    expect([
      features.statusCode,
      features.headers["access-control-allow-origin"],
      features.headers["cache-control"],
    ]).toEqual([200, site, "no-store"]);
    expect(features.json()).toEqual({
      helpPage: true,
      publicSiteLink: true,
      artifactCatalog: true,
      themeSync: true,
      emailCodeSignIn: true,
      googleSignIn: true,
    });

    const localization = await api.inject({ url: "/public/localization", headers: { origin: site } });
    expect([
      localization.statusCode,
      localization.headers["access-control-allow-origin"],
      localization.headers["cache-control"],
    ]).toEqual([200, site, "no-store"]);
    expect(localization.json()).toMatchObject({ locale: "en-US", direction: "ltr", currency: "USD" });
    expect((await api.inject("/rpc/workspace/features")).headers["cache-control"]).toBe("no-store");
    expect((await api.inject("/rpc/workspace/localization")).headers["cache-control"]).toBe("no-store");
  });
});

test("restricts public branding/content CORS and keeps operator routes disabled by default", async () => {
  const site = "https://site.example";
  const api = createApi(undefined, { siteOrigin: site });
  try {
    expect(
      (await api.inject({ url: "/public/branding", headers: { origin: "https://other.example" } })).statusCode,
    ).toBe(403);
    expect(
      (await api.inject({ url: "/public/content", headers: { origin: "https://other.example" } })).statusCode,
    ).toBe(403);
    expect(
      (await api.inject({ method: "POST", url: "/public/branding", headers: { origin: site } })).statusCode,
    ).toBe(404);
    expect((await api.inject({ method: "POST", url: "/internal/config/publish" })).statusCode).toBe(404);
  } finally {
    await api.close();
  }
});

test("recovers initialized durable public settings after API restart with Postgres unreachable", async () => {
  const folder = await mkdtemp(join(tmpdir(), "slides-restart-recovery-"));
  const path = join(folder, "public-copy.json");
  const absentDb = () =>
    createDatabase({
      ...parseAppDatabaseEnv({ APP_PROFILE: "local" }),
      appUrl: "postgresql://slides_app:unused@127.0.0.1:1/slides_local",
      connectTimeoutMs: 250,
    });
  try {
    await writeFile(path, initialCopy);
    const copy = { publicSettingsCopyFile: path, settingsDelivery };
    const first = createApi(undefined, { ...copy, database: absentDb() });
    await first.ready();
    await first.close();

    const restarted = createApi(undefined, { ...copy, database: absentDb() });
    try {
      await restarted.ready();
      const health = await restarted.inject("/healthz");
      const bootstrap = await restarted.inject("/rpc/workspace/bootstrap");
      expect([health.statusCode, bootstrap.statusCode]).toEqual([200, 200]);
      expect(bootstrap.json()).toEqual({
        json: { appName: "Updated", artifactTypes: [{ key: "slides", label: "Decks" }] },
      });
    } finally {
      await restarted.close();
    }
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

const bootstrapBodySchema = z.object({
  json: z.object({ appName: z.string().optional(), code: z.string().optional() }),
});

test("keeps warm bootstrap through a corrupt copy, fails cold after restart and recovers after repair", async () => {
  const folder = await mkdtemp(join(tmpdir(), "slides-warm-cold-"));
  const path = join(folder, "public-copy.json");
  const bootstrapName = async (api: ReturnType<typeof createApi>) => {
    const response = await api.inject("/rpc/workspace/bootstrap");
    const body = bootstrapBodySchema.parse(response.json());
    return [response.statusCode, body.json.appName ?? body.json.code];
  };
  try {
    await writeFile(path, JSON.stringify({ ...revisedEnvelope, settings: updatedProduct }));
    const warm = createApi(undefined, { publicSettingsCopyFile: path, settingsDelivery });
    expect(await bootstrapName(warm)).toEqual([200, "Updated"]);
    await writeFile(path, "{corrupt");
    expect(await bootstrapName(warm)).toEqual([200, "Updated"]);
    await warm.close();

    const cold = createApi(undefined, { publicSettingsCopyFile: path, settingsDelivery });
    try {
      expect(await bootstrapName(cold)).toEqual([503, "SERVICE_UNAVAILABLE"]);
      expect((await cold.inject("/healthz")).statusCode).toBe(200);
      await writeFile(path, JSON.stringify(revisedEnvelope));
      expect(await bootstrapName(cold)).toEqual([200, "Revised"]);
    } finally {
      await cold.close();
    }
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
