import { privateAccessErrors, privateRpcPrefix } from "@acme/api-contract";
import type { Principal } from "@acme/auth";
import { defaultLimits, defaultProductSettings } from "@acme/config";
import Fastify from "fastify";
import { expect, onTestFinished, test } from "vitest";
import { fixtureEmailChangeCodes } from "../../../tests/fakes/clerk.ts";
import { registerAccountPreferencesRoutes } from "./account-preferences-routes.ts";
import { createBillingRouter } from "./billing-routes.ts";
import { sendSanitizedFastifyError } from "./error-handler.ts";
import { createMemoryPublicSettingsStore } from "./public-settings-store.ts";
import { createMigratedAppDatabase, injectPrivateRpc } from "./tests/helpers.ts";

const provisionedAt = new Date("2026-12-28T10:00:00.000Z");
const sessionExpiresAt = new Date("2026-12-28T11:00:00.000Z");
const unavailable = { json: { data: { code: "SERVICE_UNAVAILABLE" } } };
const reverify = { json: { data: { code: "REVERIFICATION_REQUIRED" } } };

/** Mounts only the account routes, with the principal the private request hook would have set. */
async function createAccountRoutesApi() {
  const { database } = await createMigratedAppDatabase();
  const account = await database.provisionAccount({
    provider: "clerk",
    subject: "user_account_routes_direct",
    settings: defaultProductSettings,
    now: provisionedAt,
  });
  let principal: Principal | null = { ...account, sessionExpiresAt };
  const api = Fastify();
  api.setErrorHandler((error, request, reply) => sendSanitizedFastifyError(error, request.id, request.log, reply));
  api.decorateRequest("principal", null);
  api.addHook("onRequest", (request, _reply, done) => {
    request.principal = principal;
    done();
  });
  const settingsStore = createMemoryPublicSettingsStore(defaultProductSettings);
  registerAccountPreferencesRoutes(api, {
    database,
    billing: createBillingRouter({ database, operationsTenantId: undefined, settingsStore }),
    settingsStore,
    emailChangeSignInWindowSeconds: 600,
  });
  onTestFinished(async () => {
    await api.close();
    await database.close();
  });
  const call = (procedure: string, input?: object, headers?: Record<string, string>) =>
    injectPrivateRpc(api, {
      url: `${privateRpcPrefix}/account/${procedure}`,
      input,
      ...(headers === undefined ? {} : { headers }),
    });
  const setPrincipal = (next: Principal | null) => {
    principal = next;
  };
  return { call, database, account, setPrincipal };
}

test("answers 401 without a principal and 404 for paths outside the account contract", async () => {
  const env = await createAccountRoutesApi();
  env.setPrincipal(null);
  const anonymous = await env.call("preferences/get");
  expect([anonymous.statusCode, anonymous.json()]).toEqual([401, privateAccessErrors.unauthorized]);
  env.setPrincipal({ ...env.account, sessionExpiresAt });
  for (const procedure of ["preferences", "preferences/delete", "billing/get"]) {
    const missing = await env.call(procedure);
    expect([procedure, missing.statusCode, missing.json()]).toEqual([
      procedure,
      404,
      privateAccessErrors.unavailable,
    ]);
  }
}, 30_000);

test("uses the first valid Accept-Language tag and ignores an unusable header", async () => {
  const env = await createAccountRoutesApi();
  const read = async (acceptLanguage: string) =>
    (await env.call("preferences/get", {}, { "accept-language": acceptLanguage })).json();
  expect(await read("de-CH;q=0.9, fr")).toMatchObject({ json: { regionalLocale: "de-CH", timeZone: "UTC" } });
  expect(await read("bad_locale!, de-CH")).toMatchObject({ json: { regionalLocale: "en-US" } });
  const saved = await env.call("preferences/update", { theme: "dark" }, { "accept-language": "pt-BR" });
  expect(saved.json()).toMatchObject({ json: { theme: "dark", regionalLocale: "pt-BR", deckLanguage: "en-US" } });
  expect(
    await env.database.withTenant(env.account.tenantId, (tx) =>
      tx.execute("SELECT user_id, theme, regional_locale FROM app.account_preferences"),
    ),
  ).toEqual([{ user_id: env.account.userId, theme: "dark", regional_locale: "pt-BR" }]);
}, 30_000);

test("reports profile reads and saves as retryable upstream failures without workspace auth", async () => {
  const env = await createAccountRoutesApi();
  const read = await env.call("profile/get");
  expect(read.statusCode).toBe(503);
  expect(read.json()).toMatchObject(unavailable);
  const save = await env.call("profile/update", { displayName: "Ada" });
  expect(save.statusCode).toBe(503);
  expect(save.json()).toMatchObject(unavailable);
  expect(
    await env.database.withTenant(env.account.tenantId, (tx) =>
      tx.execute("SELECT display_name FROM app.account_profiles"),
    ),
  ).toEqual([]);
}, 30_000);

test("checks the default sign-in window before any email change reaches workspace auth", async () => {
  const env = await createAccountRoutesApi();
  const windowSeconds = defaultLimits.emailChangeSignInWindowSeconds;
  const attempt = async (firstFactorAgeSeconds: number) => {
    env.setPrincipal({ ...env.account, sessionExpiresAt, firstFactorAgeSeconds });
    return Promise.all([
      env.call("profile/email/change", { email: "new@example.test" }),
      env.call("profile/email/verify", { email: "new@example.test", code: fixtureEmailChangeCodes.valid }),
    ]);
  };
  for (const age of [windowSeconds + 1, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    const [change, verify] = await attempt(age);
    expect([age, change.statusCode, verify.statusCode]).toEqual([age, 403, 403]);
    expect([change.json(), verify.json()]).toMatchObject([reverify, reverify]);
  }
  for (const age of [0, windowSeconds]) {
    const [change, verify] = await attempt(age);
    expect([age, change.statusCode, verify.statusCode]).toEqual([age, 503, 503]);
    expect([change.json(), verify.json()]).toMatchObject([unavailable, unavailable]);
  }
}, 30_000);
