import { privateAccessErrors } from "@acme/api-contract";
import { createClerkWorkspaceAuth } from "@acme/auth";
import { defaultProductSettings, type ProductSettings } from "@acme/config";
import { createDatabase, parseAppDatabaseEnv } from "@acme/db";
import { createLogger } from "@acme/logger";
import { expect, onTestFinished, test } from "vitest";
import { clerkFixture, clerkFixtureProvider } from "../../../tests/fakes/clerk.ts";
import { createMigratedPglitePool } from "../../../tests/fakes/runtime-config-harness.ts";
import { createApi } from "./index.ts";
import { loadOutboundBudgets } from "./outbound-budgets.ts";

const origin = "https://app.example.test";
const preferencesPath = "/private/rpc/account/preferences";
const limits = loadOutboundBudgets({}).workspaceSession;

async function setup(productSettings: ProductSettings = defaultProductSettings) {
  const pool = await createMigratedPglitePool({ useRuntimeRole: true });
  const database = createDatabase(parseAppDatabaseEnv({ APP_PROFILE: "local" }), pool);
  const first = clerkFixture(origin);
  const second = clerkFixture(origin, "active", "second", "user_preferences_second");
  const logs: string[] = [];
  const sentryEvents: { requestId: string; statusCode: number }[] = [];
  const logger = createLogger({
    write(chunk: string) {
      logs.push(chunk);
    },
  });
  const api = createApi(logger, {
    database,
    productSettings,
    workspaceOrigin: origin,
    sentry: {
      capture(requestId, statusCode) {
        sentryEvents.push({ requestId, statusCode });
      },
      captureRateLimitUnavailable() {
        sentryEvents.push({ requestId: "rate-limit", statusCode: 429 });
      },
      close: () => Promise.resolve(),
    },
    workspaceAuth: (accounts) =>
      createClerkWorkspaceAuth({ ...first.options, ...limits }, clerkFixtureProvider(first, second), accounts),
  });
  onTestFinished(() => api.close());
  for (const session of [first, second]) {
    const grant = await api.inject({
      method: "POST",
      url: "/private/session/exchange",
      headers: { authorization: `Bearer ${session.browserToken}` },
    });
    expect(grant.statusCode).toBe(200);
  }
  const call = (
    name: "get" | "update",
    token?: string,
    input?: object,
    browserOrigin?: string,
    extraHeaders?: Record<string, string>,
  ) =>
    api.inject({
      method: "POST",
      url: `${preferencesPath}/${name}`,
      headers: {
        ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
        ...(browserOrigin === undefined ? {} : { origin: browserOrigin }),
        ...extraHeaders,
      },
      payload: input === undefined ? {} : { json: input },
    });
  const firstAccount = await database.resolveAccount({ provider: "clerk", subject: first.subject });
  const secondAccount = await database.resolveAccount({ provider: "clerk", subject: second.subject });
  if (!firstAccount || !secondAccount) throw new Error("Expected both fixture accounts");
  return { call, database, first, second, firstAccount, secondAccount, logs, sentryEvents };
}

test("reads defaults without writing and saves preferences only for the session account", async () => {
  const { call, database, first, second, firstAccount, secondAccount } = await setup();
  const rows = (tenantId: typeof firstAccount.tenantId) =>
    database.withTenant(tenantId, (tx) =>
      tx.execute(
        "SELECT user_id, theme, deck_language, regional_locale, time_zone, personal_instructions FROM app.account_preferences",
      ),
    );
  const read = await call("get", first.workspaceToken);
  expect(read.statusCode).toBe(200);
  expect(read.headers["cache-control"]).toBe("no-store");
  expect(read.json()).toEqual({
    json: {
      theme: "system",
      deckLanguage: "en-US",
      regionalLocale: "en-US",
      timeZone: "UTC",
      personalInstructions: "",
      personalInstructionsMaxLength: 2_000,
    },
  });
  expect(
    (
      await call("get", first.workspaceToken, {
        browserLanguage: "fr-FR",
        browserLocale: "de-DE",
        browserTimeZone: "Europe/Berlin",
      })
    ).json(),
  ).toEqual({
    json: {
      theme: "system",
      deckLanguage: "en-US",
      regionalLocale: "de-DE",
      timeZone: "Europe/Berlin",
      personalInstructions: "",
      personalInstructionsMaxLength: 2_000,
    },
  });
  expect(
    (await call("get", first.workspaceToken, {}, undefined, { "accept-language": "ja-JP,en;q=0.8" })).json(),
  ).toEqual({
    json: {
      theme: "system",
      deckLanguage: "en-US",
      regionalLocale: "ja-JP",
      timeZone: "UTC",
      personalInstructions: "",
      personalInstructionsMaxLength: 2_000,
    },
  });
  expect((await call("update", first.workspaceToken, {})).json()).toEqual({
    json: {
      theme: "system",
      deckLanguage: "en-US",
      regionalLocale: "en-US",
      timeZone: "UTC",
      personalInstructions: "",
      personalInstructionsMaxLength: 2_000,
    },
  });
  expect(await rows(firstAccount.tenantId)).toEqual([]);

  expect((await call("update", first.workspaceToken, { theme: "dark" })).json()).toEqual({
    json: {
      theme: "dark",
      deckLanguage: "en-US",
      regionalLocale: "en-US",
      timeZone: "UTC",
      personalInstructions: "",
      personalInstructionsMaxLength: 2_000,
    },
  });
  expect(
    (
      await call("update", first.workspaceToken, {
        deckLanguage: "en-US",
        regionalLocale: "de-DE",
        timeZone: "Europe/Berlin",
        personalInstructions: "Keep slides concise.\nUse active voice.",
      })
    ).json(),
  ).toEqual({
    json: {
      theme: "dark",
      deckLanguage: "en-US",
      regionalLocale: "de-DE",
      timeZone: "Europe/Berlin",
      personalInstructions: "Keep slides concise.\nUse active voice.",
      personalInstructionsMaxLength: 2_000,
    },
  });
  expect((await call("get", second.workspaceToken)).json()).toEqual({
    json: {
      theme: "system",
      deckLanguage: "en-US",
      regionalLocale: "en-US",
      timeZone: "UTC",
      personalInstructions: "",
      personalInstructionsMaxLength: 2_000,
    },
  });
  expect((await call("update", second.workspaceToken, { theme: "light" })).json()).toEqual({
    json: {
      theme: "light",
      deckLanguage: "en-US",
      regionalLocale: "en-US",
      timeZone: "UTC",
      personalInstructions: "",
      personalInstructionsMaxLength: 2_000,
    },
  });
  expect((await call("update", first.workspaceToken, {})).json()).toEqual({
    json: {
      theme: "dark",
      deckLanguage: "en-US",
      regionalLocale: "de-DE",
      timeZone: "Europe/Berlin",
      personalInstructions: "Keep slides concise.\nUse active voice.",
      personalInstructionsMaxLength: 2_000,
    },
  });
  expect(await rows(firstAccount.tenantId)).toEqual([
    {
      user_id: firstAccount.userId,
      theme: "dark",
      deck_language: "en-US",
      regional_locale: "de-DE",
      time_zone: "Europe/Berlin",
      personal_instructions: "Keep slides concise.\nUse active voice.",
    },
  ]);
  expect(await rows(secondAccount.tenantId)).toEqual([
    {
      user_id: secondAccount.userId,
      theme: "light",
      deck_language: "en-US",
      regional_locale: "en-US",
      time_zone: "UTC",
      personal_instructions: "",
    },
  ]);

  expect((await call("update", first.workspaceToken, { theme: "system" })).json()).toEqual({
    json: {
      theme: "system",
      deckLanguage: "en-US",
      regionalLocale: "de-DE",
      timeZone: "Europe/Berlin",
      personalInstructions: "Keep slides concise.\nUse active voice.",
      personalInstructionsMaxLength: 2_000,
    },
  });
  expect(await rows(firstAccount.tenantId)).toEqual([
    {
      user_id: firstAccount.userId,
      theme: "system",
      deck_language: "en-US",
      regional_locale: "de-DE",
      time_zone: "Europe/Berlin",
      personal_instructions: "Keep slides concise.\nUse active voice.",
    },
  ]);
}, 30_000);

test("enforces default and configured personal instructions limits without logging the text", async () => {
  const defaultMarker = "DEFAULT_SECRET_INSTRUCTION_MARKER";
  const defaultEnv = await setup();
  const atDefaultLimit = defaultMarker + "a".repeat(2_000 - defaultMarker.length);
  const savedDefault = await defaultEnv.call("update", defaultEnv.first.workspaceToken, {
    personalInstructions: atDefaultLimit,
  });
  expect(savedDefault.statusCode).toBe(200);
  expect(savedDefault.json()).toMatchObject({
    json: {
      personalInstructions: atDefaultLimit,
      personalInstructionsMaxLength: 2_000,
    },
  });

  const overDefault = await defaultEnv.call("update", defaultEnv.first.workspaceToken, {
    personalInstructions: `${atDefaultLimit}x`,
  });
  expect(overDefault.statusCode).toBe(400);
  expect(overDefault.json()).toMatchObject({
    json: {
      data: {
        code: "VALIDATION_ERROR",
        issues: [
          {
            path: "personalInstructions",
            message: "Personal instructions must be 2000 characters or fewer.",
          },
        ],
      },
    },
  });
  expect(overDefault.body).not.toContain(defaultMarker);
  expect(defaultEnv.logs.join("")).not.toContain(defaultMarker);
  expect(JSON.stringify(defaultEnv.sentryEvents)).not.toContain(defaultMarker);

  const customMarker = "CUSTOM_SECRET_INSTRUCTION_MARKER";
  const customEnv = await setup({ ...defaultProductSettings, personalInstructionsMaxLength: 250 });
  expect((await customEnv.call("get", customEnv.first.workspaceToken)).json()).toMatchObject({
    json: { personalInstructions: "", personalInstructionsMaxLength: 250 },
  });

  const atCustomLimit = customMarker + "b".repeat(250 - customMarker.length);
  const savedCustom = await customEnv.call("update", customEnv.first.workspaceToken, {
    personalInstructions: atCustomLimit,
  });
  expect(savedCustom.statusCode).toBe(200);
  expect((await customEnv.call("get", customEnv.first.workspaceToken)).json()).toMatchObject({
    json: { personalInstructions: atCustomLimit, personalInstructionsMaxLength: 250 },
  });

  const overCustom = await customEnv.call("update", customEnv.first.workspaceToken, {
    personalInstructions: `${atCustomLimit}z`,
  });
  expect(overCustom.statusCode).toBe(400);
  expect(overCustom.json()).toMatchObject({
    json: {
      data: {
        code: "VALIDATION_ERROR",
        issues: [
          {
            path: "personalInstructions",
            message: "Personal instructions must be 250 characters or fewer.",
          },
        ],
      },
    },
  });
  expect(overCustom.body).not.toContain(customMarker);
  expect(customEnv.logs.join("")).not.toContain(customMarker);
  expect(JSON.stringify(customEnv.sentryEvents)).not.toContain(customMarker);
  expect(
    (await customEnv.call("update", customEnv.first.workspaceToken, { personalInstructionsMaxLength: 500 }))
      .statusCode,
  ).toBe(400);
}, 30_000);

test("blocks missing sessions, browser origins and inputs outside the preferences contract", async () => {
  const { call, database, first, firstAccount, secondAccount } = await setup();
  const anonymous = await call("get");
  expect(anonymous.statusCode).toBe(401);
  expect(anonymous.json()).toEqual(privateAccessErrors.unauthorized);

  for (const browserOrigin of [origin, "https://other.example.test", "null"]) {
    const browser = await call("update", first.workspaceToken, { theme: "dark" }, browserOrigin);
    expect(browser.statusCode).toBe(403);
    expect(browser.headers["access-control-allow-origin"]).toBeUndefined();
  }
  for (const input of [
    { theme: "sepia" },
    { deckLanguage: "fr-FR" },
    { deckLanguage: "en-us" },
    { deckLanguage: "bad_locale!" },
    { regionalLocale: "bad_locale!" },
    { timeZone: "Mars/Olympus" },
    { personalInstructions: 42 },
    { personalInstructionsMaxLength: 500 },
    { tenantId: secondAccount.tenantId },
    { userId: secondAccount.userId },
  ]) {
    const rejected = await call("update", first.workspaceToken, input);
    expect(rejected.statusCode).toBe(400);
    expect(rejected.json()).toMatchObject({ json: { data: { code: "VALIDATION_ERROR" } } });
  }
  expect((await call("get", first.workspaceToken, { userId: secondAccount.userId })).statusCode).toBe(400);
  expect((await call("get", first.workspaceToken, { browserLocale: "bad_locale!" })).statusCode).toBe(400);
  expect((await call("get", first.workspaceToken, { browserTimeZone: "Mars/Olympus" })).statusCode).toBe(400);
  first.setSessionStatus("revoked");
  const revoked = await call("update", first.workspaceToken, { theme: "dark" });
  expect(revoked.statusCode).toBe(401);
  expect(revoked.json()).toEqual(privateAccessErrors.unauthorized);
  const rows = await database.withTenant(firstAccount.tenantId, (tx) =>
    tx.execute(
      "SELECT theme, deck_language, regional_locale, time_zone, personal_instructions FROM app.account_preferences",
    ),
  );
  expect(rows).toEqual([]);
}, 30_000);
