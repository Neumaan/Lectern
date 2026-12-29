import { privateAccessErrors } from "@acme/api-contract";
import { defaultProductSettings, type ProductSettings } from "@acme/config";
import type { TenantId } from "@acme/ids";
import { expect, test } from "vitest";
import { clerkFixture } from "../../../tests/fakes/clerk.ts";
import {
  createLogCapture,
  createSentryCapture,
  createTwoAccountRpcApi,
  injectPrivateRpc,
} from "./tests/helpers.ts";

const origin = "https://app.example.test";
const preferencesPath = "/private/rpc/account/preferences";
const defaultPayload = {
  theme: "system",
  deckLanguage: "en-US",
  regionalLocale: "en-US",
  timeZone: "UTC",
  personalInstructions: "",
  personalInstructionsMaxLength: 2_000,
  deckLanguages: { offered: ["en-US"], fallback: "en-US" },
};

async function setup(productSettings: ProductSettings = defaultProductSettings) {
  const first = clerkFixture(origin);
  const second = clerkFixture(origin, "active", "second", "user_preferences_second");
  const { logger, logs } = createLogCapture();
  const { sentry, envelopes: sentryEnvelopes } = await createSentryCapture(logs);
  const { api, database, firstAccount, secondAccount } = await createTwoAccountRpcApi({
    origin,
    first,
    second,
    productSettings,
    logger,
    sentry,
  });
  const call = (
    name: "get" | "update",
    params: { token?: string; input?: object; headers?: Record<string, string> } = {},
  ) => injectPrivateRpc(api, { url: `${preferencesPath}/${name}`, ...params });
  return { call, database, first, second, firstAccount, secondAccount, logs, sentryEnvelopes };
}

const selectPrefs = (env: Awaited<ReturnType<typeof setup>>, tenantId: TenantId) =>
  env.database.withTenant(tenantId, (tx) =>
    tx.execute(
      "SELECT user_id, theme, deck_language, regional_locale, time_zone, personal_instructions FROM app.account_preferences",
    ),
  );

test("reads defaults without writing and honors browser language hints", async () => {
  const env = await setup();
  const read = await env.call("get", { token: env.first.workspaceToken });
  expect([read.statusCode, read.headers["cache-control"], read.json()]).toEqual([
    200,
    "no-store",
    { json: defaultPayload },
  ]);
  const hinted = await env.call("get", {
    token: env.first.workspaceToken,
    input: { browserLanguage: "fr-FR", browserLocale: "de-DE", browserTimeZone: "Europe/Berlin" },
  });
  expect(hinted.json()).toEqual({
    json: { ...defaultPayload, regionalLocale: "de-DE", timeZone: "Europe/Berlin" },
  });
  const accepted = await env.call("get", {
    token: env.first.workspaceToken,
    input: {},
    headers: { "accept-language": "ja-JP,en;q=0.8" },
  });
  expect(accepted.json()).toEqual({ json: { ...defaultPayload, regionalLocale: "ja-JP" } });
  expect((await env.call("update", { token: env.first.workspaceToken, input: {} })).json()).toEqual({
    json: defaultPayload,
  });
  expect(await selectPrefs(env, env.firstAccount.tenantId)).toEqual([]);
}, 30_000);

test("starts accounts on the published theme mode, unless the published theme is switched off", async () => {
  const theme = { defaultMode: "dark" as const };
  const published = await setup({ ...defaultProductSettings, theme });
  expect((await published.call("get", { token: published.first.workspaceToken })).json()).toEqual({
    json: { ...defaultPayload, theme: "dark" },
  });
  const unsynced = await setup({ ...defaultProductSettings, theme, features: { themeSync: false } });
  expect((await unsynced.call("get", { token: unsynced.first.workspaceToken })).json()).toEqual({
    json: defaultPayload,
  });
}, 30_000);

test("keeps browser defaults on the first partial save and leaves them stored on later updates", async () => {
  const env = await setup();
  const hints = { browserLocale: "fr-FR", browserTimeZone: "Europe/Paris" };
  const save = (input: object) => env.call("update", { token: env.first.workspaceToken, input });
  const first = await save({ ...hints, theme: "dark" });
  const saved = { ...defaultPayload, theme: "dark", regionalLocale: "fr-FR", timeZone: "Europe/Paris" };
  expect([first.statusCode, first.json()]).toEqual([200, { json: saved }]);

  const second = await save({ browserLocale: "ja-JP", browserTimeZone: "Asia/Tokyo", theme: "light" });
  expect([second.statusCode, second.json()]).toEqual([200, { json: { ...saved, theme: "light" } }]);
  expect(await selectPrefs(env, env.firstAccount.tenantId)).toEqual([
    {
      user_id: env.firstAccount.userId,
      theme: "light",
      deck_language: "en-US",
      regional_locale: "fr-FR",
      time_zone: "Europe/Paris",
      personal_instructions: "",
    },
  ]);
}, 30_000);

async function assertFullPreferencesSaved(env: Awaited<ReturnType<typeof setup>>) {
  const full = {
    deckLanguage: "en-US",
    regionalLocale: "de-DE",
    timeZone: "Europe/Berlin",
    personalInstructions: "Keep slides concise.\nUse active voice.",
  };
  const set = (token: string, input: object) => env.call("update", { token, input });
  expect((await set(env.first.workspaceToken, { theme: "dark" })).json()).toEqual({
    json: { ...defaultPayload, theme: "dark" },
  });
  expect((await set(env.first.workspaceToken, full)).json()).toEqual({
    json: { ...defaultPayload, ...full, theme: "dark" },
  });
  expect((await env.call("get", { token: env.second.workspaceToken })).json()).toEqual({ json: defaultPayload });
  expect((await set(env.second.workspaceToken, { theme: "light" })).json()).toEqual({
    json: { ...defaultPayload, theme: "light" },
  });
  expect((await set(env.first.workspaceToken, { theme: "system" })).json()).toEqual({
    json: { ...defaultPayload, ...full, theme: "system" },
  });
  return full;
}

test("saves preferences strictly within each session account tenant", async () => {
  const env = await setup();
  const full = await assertFullPreferencesSaved(env);
  expect(await selectPrefs(env, env.firstAccount.tenantId)).toEqual([
    {
      user_id: env.firstAccount.userId,
      theme: "system",
      deck_language: "en-US",
      regional_locale: "de-DE",
      time_zone: "Europe/Berlin",
      personal_instructions: full.personalInstructions,
    },
  ]);
  expect(await selectPrefs(env, env.secondAccount.tenantId)).toEqual([
    {
      user_id: env.secondAccount.userId,
      theme: "light",
      deck_language: "en-US",
      regional_locale: "en-US",
      time_zone: "UTC",
      personal_instructions: "",
    },
  ]);
}, 30_000);

async function assertInstructionsLimit(env: Awaited<ReturnType<typeof setup>>, maxLength: number, marker: string) {
  const atLimit = marker + "a".repeat(maxLength - marker.length);
  const saved = await env.call("update", {
    token: env.first.workspaceToken,
    input: { personalInstructions: atLimit },
  });
  expect(saved.statusCode).toBe(200);
  expect(saved.json()).toMatchObject({
    json: { personalInstructions: atLimit, personalInstructionsMaxLength: maxLength },
  });
  const over = await env.call("update", {
    token: env.first.workspaceToken,
    input: { personalInstructions: `${atLimit}x` },
  });
  expect(over.statusCode).toBe(400);
  expect(over.json()).toMatchObject({
    json: {
      data: {
        code: "VALIDATION_ERROR",
        issues: [
          {
            path: "personalInstructions",
            message: "Check this field and enter a valid value.",
            code: "too_long",
            limit: maxLength,
          },
        ],
      },
    },
  });
  expect(over.body).not.toContain(marker);
  expect(env.logs.join("")).toContain('"errCode":"VALIDATION_ERROR"');
  expect(env.logs.join("")).not.toContain(marker);
  expect(env.sentryEnvelopes).toEqual([]);
}

test("enforces default and configured personal instructions limits without leaking text", async () => {
  await assertInstructionsLimit(await setup(), 2_000, "DEFAULT_SECRET_INSTRUCTION_MARKER");
  const customEnv = await setup({ ...defaultProductSettings, personalInstructionsMaxLength: 250 });
  expect((await customEnv.call("get", { token: customEnv.first.workspaceToken })).json()).toMatchObject({
    json: { personalInstructions: "", personalInstructionsMaxLength: 250 },
  });
  await assertInstructionsLimit(customEnv, 250, "CUSTOM_SECRET_INSTRUCTION_MARKER");
  expect(
    (
      await customEnv.call("update", {
        token: customEnv.first.workspaceToken,
        input: { personalInstructionsMaxLength: 500 },
      })
    ).statusCode,
  ).toBe(400);
}, 30_000);

const invalidPreferenceInputs = (tenantId: string, userId: string) => [
  { theme: "sepia" },
  { deckLanguage: "fr-FR" },
  { deckLanguage: "en-us" },
  { deckLanguage: "bad_locale!" },
  { regionalLocale: "bad_locale!" },
  { timeZone: "Mars/Olympus" },
  { personalInstructions: 42 },
  { personalInstructionsMaxLength: 500 },
  { tenantId },
  { userId },
];

test("blocks missing sessions, browser origins, revoked sessions and invalid inputs", async () => {
  const env = await setup();
  const anonymous = await env.call("get");
  expect([anonymous.statusCode, anonymous.json()]).toEqual([401, privateAccessErrors.unauthorized]);
  for (const browserOrigin of [origin, "https://other.example.test", "null"]) {
    const browser = await env.call("update", {
      token: env.first.workspaceToken,
      input: { theme: "dark" },
      headers: { origin: browserOrigin },
    });
    expect([browser.statusCode, browser.headers["access-control-allow-origin"]]).toEqual([403, undefined]);
  }
  for (const input of invalidPreferenceInputs(env.secondAccount.tenantId, env.secondAccount.userId)) {
    const rejected = await env.call("update", { token: env.first.workspaceToken, input });
    expect(rejected.statusCode).toBe(400);
    expect(rejected.json()).toMatchObject({ json: { data: { code: "VALIDATION_ERROR" } } });
  }
  for (const input of [
    { userId: env.secondAccount.userId },
    { browserLocale: "bad_locale!" },
    { browserTimeZone: "Mars/Olympus" },
  ]) {
    expect((await env.call("get", { token: env.first.workspaceToken, input })).statusCode).toBe(400);
  }
  env.first.setSessionStatus("revoked");
  const revoked = await env.call("update", { token: env.first.workspaceToken, input: { theme: "dark" } });
  expect([revoked.statusCode, revoked.json()]).toEqual([401, privateAccessErrors.unauthorized]);
  expect(await selectPrefs(env, env.firstAccount.tenantId)).toEqual([]);
}, 30_000);
