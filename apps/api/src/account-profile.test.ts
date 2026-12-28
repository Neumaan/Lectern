import { privateAccessErrors } from "@acme/api-contract";
import { createClerkWorkspaceAuth } from "@acme/auth";
import { defaultProductSettings, type ProductSettings } from "@acme/config";
import { createDatabase, parseAppDatabaseEnv } from "@acme/db";
import { expect, onTestFinished, test } from "vitest";
import { clerkFixture, clerkFixtureProvider, fixtureEmailChangeCodes } from "../../../tests/fakes/clerk.ts";
import { createMigratedPglitePool } from "../../../tests/fakes/runtime-config-harness.ts";
import { createApi } from "./index.ts";
import { loadOutboundBudgets } from "./outbound-budgets.ts";
import { isAccountWritePath } from "./rate-limit.ts";

const origin = "https://app.example.test";
const profilePath = "/private/rpc/account/profile";
const limits = loadOutboundBudgets({}).workspaceSession;
const googleAvatar = "https://lh3.googleusercontent.com/a/ada-avatar=s96-c";

async function setup(productSettings: ProductSettings = defaultProductSettings) {
  const pool = await createMigratedPglitePool({ useRuntimeRole: true });
  const database = createDatabase(parseAppDatabaseEnv({ APP_PROFILE: "local" }), pool);
  const first = clerkFixture(origin, "active", "profilea", "user_profile_first", undefined, undefined, {
    email: "ada@example.test",
    google: {
      firstName: "Ada",
      lastName: "Lovelace",
      avatarUrl: googleAvatar,
    },
  });
  const second = clerkFixture(origin, "active", "profileb", "user_profile_second", undefined, undefined, {
    email: "bob@example.test",
  });
  const api = createApi(undefined, {
    database,
    productSettings,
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
  const call = (name: "get" | "update", token?: string, input?: object) =>
    api.inject({
      method: "POST",
      url: `${profilePath}/${name}`,
      headers: token === undefined ? {} : { authorization: `Bearer ${token}` },
      payload: input === undefined ? {} : { json: input },
    });
  const exchange = (browserToken: string) =>
    api.inject({
      method: "POST",
      url: "/private/session/exchange",
      headers: { authorization: `Bearer ${browserToken}` },
    });
  const firstAccount = await database.resolveAccount({ provider: "clerk", subject: first.subject });
  const secondAccount = await database.resolveAccount({ provider: "clerk", subject: second.subject });
  if (!firstAccount || !secondAccount) throw new Error("Expected both fixture accounts");
  return { call, exchange, database, first, second, firstAccount, secondAccount };
}

test("seeds display name from Google, returns no provider identifiers and never stores provider data", async () => {
  const { call, database, first, second, firstAccount, secondAccount } = await setup();

  const readFirst = await call("get", first.workspaceToken);
  expect(readFirst.statusCode).toBe(200);
  expect(readFirst.headers["cache-control"]).toBe("no-store");
  expect(readFirst.json()).toEqual({
    json: {
      displayName: "Ada Lovelace",
      displayNameMaxLength: 80,
      email: "ada@example.test",
      avatarUrl: googleAvatar,
      linkedMethods: ["email", "google"],
    },
  });

  const body = readFirst.body;
  for (const forbidden of [
    first.subject,
    first.sessionId,
    "idn_profilea_email",
    "ext_profilea_google",
    "oauth_google",
    "primary_email_address_id",
    "user_id",
    '"sub"',
    "clerk",
  ]) {
    expect(body).not.toContain(forbidden);
  }

  const readSecond = await call("get", second.workspaceToken);
  expect(readSecond.statusCode).toBe(200);
  expect(readSecond.json()).toEqual({
    json: {
      displayName: "",
      displayNameMaxLength: 80,
      email: "bob@example.test",
      avatarUrl: null,
      linkedMethods: ["email"],
    },
  });

  // Only display_name is stored in app.account_preferences; email, avatar and linked methods stay in @acme/auth.
  const firstRows = await database.withTenant(firstAccount.tenantId, (tx) =>
    tx.execute("SELECT display_name FROM app.account_preferences"),
  );
  expect(firstRows).toEqual([{ display_name: "Ada Lovelace" }]);
  const secondRows = await database.withTenant(secondAccount.tenantId, (tx) =>
    tx.execute("SELECT display_name FROM app.account_preferences"),
  );
  expect(secondRows).toEqual([]);
  const firstUsers = await database.withTenant(firstAccount.tenantId, (tx) =>
    tx.execute("SELECT * FROM app.users"),
  );
  expect(JSON.stringify(firstUsers)).not.toContain("ada@example.test");
  expect(JSON.stringify(firstUsers)).not.toContain("googleusercontent.com");
}, 30_000);

test("saves trimmed display name per account and never overwrites it on repeat sign-in", async () => {
  const { call, exchange, first, second } = await setup();

  const updated = await call("update", first.workspaceToken, { displayName: "  Ada L.  " });
  expect(updated.statusCode).toBe(200);
  expect(updated.json()).toEqual({
    json: {
      displayName: "Ada L.",
      displayNameMaxLength: 80,
      email: "ada@example.test",
      avatarUrl: googleAvatar,
      linkedMethods: ["email", "google"],
    },
  });

  // Re-exchanging the browser token keeps the customer's edited display name.
  expect((await exchange(first.browserToken)).statusCode).toBe(200);
  const afterRepeatSignIn = await call("get", first.workspaceToken);
  expect(afterRepeatSignIn.json()).toEqual({
    json: {
      displayName: "Ada L.",
      displayNameMaxLength: 80,
      email: "ada@example.test",
      avatarUrl: googleAvatar,
      linkedMethods: ["email", "google"],
    },
  });

  // Tenant isolation: second account is unaffected by first account's update.
  expect((await call("get", second.workspaceToken)).json()).toEqual({
    json: {
      displayName: "",
      displayNameMaxLength: 80,
      email: "bob@example.test",
      avatarUrl: null,
      linkedMethods: ["email"],
    },
  });
}, 30_000);

test("enforces auth, strict input keys and runtime displayNameMaxLength bounds", async () => {
  const env = await setup({ ...defaultProductSettings, displayNameMaxLength: 10 });

  const unauth = await env.call("get");
  expect(unauth.statusCode).toBe(401);
  expect(unauth.json()).toEqual(privateAccessErrors.unauthorized);

  // Google name "Ada Lovelace" (12 chars) is truncated to the runtime max length (10) at provisioning.
  const seeded = await env.call("get", env.first.workspaceToken);
  expect(seeded.statusCode).toBe(200);
  expect(seeded.json()).toMatchObject({
    json: { displayName: "Ada Lovela", displayNameMaxLength: 10 },
  });

  const empty = await env.call("update", env.first.workspaceToken, { displayName: "   " });
  expect(empty.statusCode).toBe(400);
  expect(empty.json()).toMatchObject({
    json: {
      data: {
        code: "VALIDATION_ERROR",
        issues: [{ path: "displayName", message: "Enter a display name." }],
      },
    },
  });

  const tooLong = await env.call("update", env.first.workspaceToken, { displayName: "x".repeat(11) });
  expect(tooLong.statusCode).toBe(400);
  expect(tooLong.json()).toMatchObject({
    json: {
      data: {
        code: "VALIDATION_ERROR",
        issues: [{ path: "displayName", message: "Display name must be 10 characters or fewer." }],
      },
    },
  });

  const atLimit = await env.call("update", env.first.workspaceToken, { displayName: "x".repeat(10) });
  expect(atLimit.statusCode).toBe(200);
  expect(atLimit.json()).toMatchObject({ json: { displayName: "x".repeat(10), displayNameMaxLength: 10 } });

  for (const extra of [
    { displayName: "Ada", userId: env.secondAccount.userId },
    { displayName: "Ada", tenantId: env.secondAccount.tenantId },
    { displayName: "Ada", email: "evil@example.test" },
    { displayName: "Ada", avatarUrl: googleAvatar },
    { displayName: "Ada", displayNameMaxLength: 200 },
  ]) {
    expect((await env.call("update", env.first.workspaceToken, extra)).statusCode).toBe(400);
  }
}, 30_000);

async function setupEmailChange({
  windowSeconds = 600,
  firstFactorMinutes,
  elapsedSeconds = 0,
}: {
  windowSeconds?: number;
  firstFactorMinutes: number | undefined;
  elapsedSeconds?: number;
}) {
  const pool = await createMigratedPglitePool({ useRuntimeRole: true });
  const database = createDatabase(parseAppDatabaseEnv({ APP_PROFILE: "local" }), pool);
  const iat = Date.parse("2026-12-28T10:00:00.000Z") / 1_000;
  const factorClaims = firstFactorMinutes === undefined ? undefined : { iat, fva: [firstFactorMinutes, -1] };
  const fixture = clerkFixture(
    origin,
    "active",
    "emailflow",
    "user_email_flow",
    factorClaims,
    { iat, exp: iat + 3_600, now: () => new Date((iat + elapsedSeconds) * 1_000) },
    { email: "old@example.test" },
  );
  const api = createApi(undefined, {
    database,
    productSettings: defaultProductSettings,
    workspaceOrigin: origin,
    emailChangeSignInWindowSeconds: windowSeconds,
    workspaceAuth: (accounts) =>
      createClerkWorkspaceAuth(
        { ...fixture.options, ...limits, now: () => new Date((iat + elapsedSeconds) * 1_000) },
        clerkFixtureProvider(fixture),
        accounts,
      ),
  });
  onTestFinished(() => api.close());
  expect(
    (
      await api.inject({
        method: "POST",
        url: "/private/session/exchange",
        headers: { authorization: `Bearer ${fixture.browserToken}` },
      })
    ).statusCode,
  ).toBe(200);
  const accountBefore = await database.resolveAccount({ provider: "clerk", subject: fixture.subject });
  if (!accountBefore) throw new Error("Expected fixture account");
  const callEmail = (step: "change" | "verify", input: object, token?: string) =>
    api.inject({
      method: "POST",
      url: `${profilePath}/email/${step}`,
      headers: token === undefined ? {} : { authorization: `Bearer ${token}` },
      payload: { json: input },
    });
  return { api, callEmail, database, fixture, accountBefore };
}

test("refuses email change outside the sign-in window or without first-factor age", async () => {
  for (const scenario of [
    { windowSeconds: 600, firstFactorMinutes: undefined, elapsedSeconds: 0 },
    { windowSeconds: 600, firstFactorMinutes: 10, elapsedSeconds: 1 },
  ]) {
    const { callEmail, fixture } = await setupEmailChange(scenario);
    const start = await callEmail("change", { email: "new@example.test" }, fixture.workspaceToken);
    expect(start.statusCode).toBe(403);
    expect(start.json()).toMatchObject({ json: { data: { code: "REVERIFICATION_REQUIRED" } } });

    const verify = await callEmail(
      "verify",
      { email: "new@example.test", code: fixtureEmailChangeCodes.valid },
      fixture.workspaceToken,
    );
    expect(verify.statusCode).toBe(403);
    expect(verify.json()).toMatchObject({ json: { data: { code: "REVERIFICATION_REQUIRED" } } });
    expect(fixture.emailOperations).toEqual([]);
  }
}, 30_000);

test("changes the sign-in email inside the window and keeps the internal user ID unchanged", async () => {
  const { callEmail, database, fixture, accountBefore } = await setupEmailChange({
    windowSeconds: 600,
    firstFactorMinutes: 9,
    elapsedSeconds: 60,
  });

  const unauth = await callEmail("change", { email: "new@example.test" });
  expect(unauth.statusCode).toBe(401);

  const invalid = await callEmail("change", { email: "not-an-email" }, fixture.workspaceToken);
  expect(invalid.statusCode).toBe(400);

  const started = await callEmail("change", { email: "  New@Example.test " }, fixture.workspaceToken);
  expect(started.statusCode).toBe(200);
  expect(started.json()).toEqual({ json: { status: "verification-sent", email: "new@example.test" } });

  const wrongCode = await callEmail(
    "verify",
    { email: "new@example.test", code: "000000" },
    fixture.workspaceToken,
  );
  expect(wrongCode.statusCode).toBe(400);
  expect(wrongCode.json()).toMatchObject({
    json: { data: { code: "VALIDATION_ERROR", issues: [{ path: "code" }] } },
  });

  const expiredCode = await callEmail(
    "verify",
    { email: "new@example.test", code: fixtureEmailChangeCodes.expired },
    fixture.workspaceToken,
  );
  expect(expiredCode.statusCode).toBe(400);
  expect(expiredCode.json()).toMatchObject({
    json: { data: { code: "VALIDATION_ERROR", issues: [{ path: "code" }] } },
  });

  const completed = await callEmail(
    "verify",
    { email: "new@example.test", code: fixtureEmailChangeCodes.valid },
    fixture.workspaceToken,
  );
  expect(completed.statusCode).toBe(200);
  expect(completed.json()).toEqual({
    json: {
      displayName: "",
      displayNameMaxLength: 80,
      email: "new@example.test",
      avatarUrl: null,
      linkedMethods: ["email"],
    },
  });
  expect(completed.body).not.toContain(fixture.subject);
  expect(completed.body).not.toContain("idn_");
  expect(fixture.emailOperations).toEqual([
    "create:new@example.test",
    "prepare:new@example.test",
    "attempt:new@example.test",
    "attempt:new@example.test",
    "attempt:new@example.test",
    "primary:new@example.test",
    "delete:old@example.test",
  ]);

  const accountAfter = await database.resolveAccount({ provider: "clerk", subject: fixture.subject });
  expect(accountAfter).toEqual(accountBefore);
  expect(isAccountWritePath(`${profilePath}/email/change`)).toBe(true);
  expect(isAccountWritePath(`${profilePath}/email/verify`)).toBe(true);
}, 30_000);
