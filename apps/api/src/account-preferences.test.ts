import { privateAccessErrors } from "@acme/api-contract";
import { createClerkWorkspaceAuth } from "@acme/auth";
import { createDatabase, parseAppDatabaseEnv } from "@acme/db";
import { expect, onTestFinished, test } from "vitest";
import { clerkFixture, clerkFixtureProvider } from "../../../tests/fakes/clerk.ts";
import { createMigratedPglitePool } from "../../../tests/fakes/runtime-config-harness.ts";
import { createApi } from "./index.ts";
import { loadOutboundBudgets } from "./outbound-budgets.ts";

const origin = "https://app.example.test";
const preferencesPath = "/private/rpc/account/preferences";
const limits = loadOutboundBudgets({}).workspaceSession;

async function setup() {
  const pool = await createMigratedPglitePool({ useRuntimeRole: true });
  const database = createDatabase(parseAppDatabaseEnv({ APP_PROFILE: "local" }), pool);
  const first = clerkFixture(origin);
  const second = clerkFixture(origin, "active", "second", "user_preferences_second");
  const api = createApi(undefined, {
    database,
    workspaceOrigin: origin,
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
  return { call, database, first, second, firstAccount, secondAccount };
}

test("reads defaults without writing and saves preferences only for the session account", async () => {
  const { call, database, first, second, firstAccount, secondAccount } = await setup();
  const rows = (tenantId: typeof firstAccount.tenantId) =>
    database.withTenant(tenantId, (tx) =>
      tx.execute("SELECT user_id, theme, deck_language, regional_locale, time_zone FROM app.account_preferences"),
    );
  const read = await call("get", first.workspaceToken);
  expect(read.statusCode).toBe(200);
  expect(read.headers["cache-control"]).toBe("no-store");
  expect(read.json()).toEqual({
    json: { theme: "system", deckLanguage: "en-US", regionalLocale: "en-US", timeZone: "UTC" },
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
    json: { theme: "system", deckLanguage: "en-US", regionalLocale: "de-DE", timeZone: "Europe/Berlin" },
  });
  expect(
    (await call("get", first.workspaceToken, {}, undefined, { "accept-language": "ja-JP,en;q=0.8" })).json(),
  ).toEqual({
    json: { theme: "system", deckLanguage: "en-US", regionalLocale: "ja-JP", timeZone: "UTC" },
  });
  expect((await call("update", first.workspaceToken, {})).json()).toEqual({
    json: { theme: "system", deckLanguage: "en-US", regionalLocale: "en-US", timeZone: "UTC" },
  });
  expect(await rows(firstAccount.tenantId)).toEqual([]);

  expect((await call("update", first.workspaceToken, { theme: "dark" })).json()).toEqual({
    json: { theme: "dark", deckLanguage: "en-US", regionalLocale: "en-US", timeZone: "UTC" },
  });
  expect(
    (
      await call("update", first.workspaceToken, {
        deckLanguage: "en-US",
        regionalLocale: "de-DE",
        timeZone: "Europe/Berlin",
      })
    ).json(),
  ).toEqual({
    json: { theme: "dark", deckLanguage: "en-US", regionalLocale: "de-DE", timeZone: "Europe/Berlin" },
  });
  expect((await call("get", second.workspaceToken)).json()).toEqual({
    json: { theme: "system", deckLanguage: "en-US", regionalLocale: "en-US", timeZone: "UTC" },
  });
  expect((await call("update", second.workspaceToken, { theme: "light" })).json()).toEqual({
    json: { theme: "light", deckLanguage: "en-US", regionalLocale: "en-US", timeZone: "UTC" },
  });
  expect((await call("update", first.workspaceToken, {})).json()).toEqual({
    json: { theme: "dark", deckLanguage: "en-US", regionalLocale: "de-DE", timeZone: "Europe/Berlin" },
  });
  expect(await rows(firstAccount.tenantId)).toEqual([
    {
      user_id: firstAccount.userId,
      theme: "dark",
      deck_language: "en-US",
      regional_locale: "de-DE",
      time_zone: "Europe/Berlin",
    },
  ]);
  expect(await rows(secondAccount.tenantId)).toEqual([
    {
      user_id: secondAccount.userId,
      theme: "light",
      deck_language: "en-US",
      regional_locale: "en-US",
      time_zone: "UTC",
    },
  ]);

  expect((await call("update", first.workspaceToken, { theme: "system" })).json()).toEqual({
    json: { theme: "system", deckLanguage: "en-US", regionalLocale: "de-DE", timeZone: "Europe/Berlin" },
  });
  expect(await rows(firstAccount.tenantId)).toEqual([
    {
      user_id: firstAccount.userId,
      theme: "system",
      deck_language: "en-US",
      regional_locale: "de-DE",
      time_zone: "Europe/Berlin",
    },
  ]);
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
    tx.execute("SELECT theme, deck_language, regional_locale, time_zone FROM app.account_preferences"),
  );
  expect(rows).toEqual([]);
}, 30_000);
