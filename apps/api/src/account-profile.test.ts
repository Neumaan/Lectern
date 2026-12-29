import { isPrivateRpcWritePath, privateAccessErrors } from "@acme/api-contract";
import { createClerkWorkspaceAuth } from "@acme/auth";
import { defaultProductSettings, type ProductSettings } from "@acme/config";
import { expect, onTestFinished, test } from "vitest";
import { clerkFixture, clerkFixtureProvider, fixtureEmailChangeCodes } from "../../../tests/fakes/clerk.ts";
import { createApi } from "./index.ts";
import { loadOutboundBudgets } from "./outbound-budgets.ts";
import {
  createMigratedAppDatabase,
  createTwoAccountRpcApi,
  exchangeBrowserSession,
  injectPrivateRpc,
} from "./tests/helpers.ts";

const origin = "https://app.example.test";
const profilePath = "/private/rpc/account/profile";
const limits = loadOutboundBudgets({}).workspaceSession;
const googleAvatar = "https://lh3.googleusercontent.com/a/ada-avatar=s96-c";
const adaProfile = (displayName: string, displayNameMaxLength = 80) => ({
  json: {
    displayName,
    displayNameMaxLength,
    email: "ada@example.test",
    avatarUrl: googleAvatar,
    linkedMethods: ["email", "google"],
  },
});
const bobProfile = {
  json: {
    displayName: "",
    displayNameMaxLength: 80,
    email: "bob@example.test",
    avatarUrl: null,
    linkedMethods: ["email"],
  },
};

async function setup(productSettings: ProductSettings = defaultProductSettings) {
  const first = clerkFixture(origin, "active", "profilea", "user_profile_first", undefined, undefined, {
    email: "ada@example.test",
    google: { firstName: "Ada", lastName: "Lovelace", avatarUrl: googleAvatar },
  });
  const second = clerkFixture(origin, "active", "profileb", "user_profile_second", undefined, undefined, {
    email: "bob@example.test",
  });
  const { api, database, firstAccount, secondAccount } = await createTwoAccountRpcApi({
    origin,
    first,
    second,
    productSettings,
  });
  const call = (name: "get" | "update", token?: string, input?: object) =>
    injectPrivateRpc(api, { url: `${profilePath}/${name}`, token, input });
  return {
    call,
    exchange: (t: string) => exchangeBrowserSession(api, t),
    database,
    first,
    second,
    firstAccount,
    secondAccount,
  };
}

test("seeds display name from Google, hides provider identifiers and stores only display_name", async () => {
  const { call, database, first, second, firstAccount, secondAccount } = await setup();
  const readFirst = await call("get", first.workspaceToken);
  expect([readFirst.statusCode, readFirst.headers["cache-control"], readFirst.json()]).toEqual([
    200,
    "no-store",
    adaProfile("Ada Lovelace"),
  ]);
  const forbidden = [
    first.subject,
    first.sessionId,
    "idn_profilea_email",
    "ext_profilea_google",
    "oauth_google",
    "primary_email_address_id",
    "user_id",
    '"sub"',
    "clerk",
  ];
  for (const term of forbidden) expect(readFirst.body).not.toContain(term);
  const readSecond = await call("get", second.workspaceToken);
  expect([readSecond.statusCode, readSecond.json()]).toEqual([200, bobProfile]);
  expect(
    await database.withTenant(firstAccount.tenantId, (tx) =>
      tx.execute("SELECT display_name FROM app.account_profiles"),
    ),
  ).toEqual([{ display_name: "Ada Lovelace" }]);
  expect(
    await database.withTenant(secondAccount.tenantId, (tx) =>
      tx.execute("SELECT display_name FROM app.account_profiles"),
    ),
  ).toEqual([]);
  const firstUsers = await database.withTenant(firstAccount.tenantId, (tx) =>
    tx.execute("SELECT * FROM app.users"),
  );
  expect(JSON.stringify(firstUsers)).not.toContain("ada@example.test");
  expect(JSON.stringify(firstUsers)).not.toContain("googleusercontent.com");
}, 30_000);

test("saves trimmed display name per account and never overwrites it on repeat sign-in", async () => {
  const { call, exchange, first, second } = await setup();
  const updated = await call("update", first.workspaceToken, { displayName: "  Ada L.  " });
  expect([updated.statusCode, updated.json()]).toEqual([200, adaProfile("Ada L.")]);
  await exchange(first.browserToken);
  expect((await call("get", first.workspaceToken)).json()).toEqual(adaProfile("Ada L."));
  expect((await call("get", second.workspaceToken)).json()).toEqual(bobProfile);
}, 30_000);

test("enforces auth, strict input keys and runtime displayNameMaxLength bounds", async () => {
  const env = await setup({ ...defaultProductSettings, displayNameMaxLength: 10 });
  const unauth = await env.call("get");
  expect([unauth.statusCode, unauth.json()]).toEqual([401, privateAccessErrors.unauthorized]);
  expect((await env.call("get", env.first.workspaceToken)).json()).toMatchObject({
    json: { displayName: "Ada Lovela", displayNameMaxLength: 10 },
  });
  const empty = await env.call("update", env.first.workspaceToken, { displayName: "   " });
  expect(empty.statusCode).toBe(400);
  expect(empty.json()).toMatchObject({
    json: {
      data: { code: "VALIDATION_ERROR", issues: [{ path: "displayName", code: "required" }] },
    },
  });
  const tooLong = await env.call("update", env.first.workspaceToken, { displayName: "x".repeat(11) });
  expect(tooLong.statusCode).toBe(400);
  expect(tooLong.json()).toMatchObject({
    json: {
      data: {
        code: "VALIDATION_ERROR",
        issues: [{ path: "displayName", code: "too_long", limit: 10 }],
      },
    },
  });
  const atLimit = await env.call("update", env.first.workspaceToken, { displayName: "x".repeat(10) });
  expect([atLimit.statusCode, atLimit.json()]).toEqual([200, adaProfile("x".repeat(10), 10)]);
  const extraInputs = [
    { displayName: "Ada", userId: env.secondAccount.userId },
    { displayName: "Ada", tenantId: env.secondAccount.tenantId },
    { displayName: "Ada", email: "evil@example.test" },
    { displayName: "Ada", avatarUrl: googleAvatar },
    { displayName: "Ada", displayNameMaxLength: 200 },
  ];
  for (const extra of extraInputs)
    expect((await env.call("update", env.first.workspaceToken, extra)).statusCode).toBe(400);
}, 30_000);

async function setupEmailChange(params: {
  windowSeconds?: number;
  firstFactorMinutes: number | undefined;
  elapsedSeconds?: number;
}) {
  const { windowSeconds = 600, firstFactorMinutes, elapsedSeconds = 0 } = params;
  const { database } = await createMigratedAppDatabase();
  const iat = Date.parse("2026-12-28T10:00:00.000Z") / 1_000;
  const factorClaims = firstFactorMinutes === undefined ? undefined : { iat, fva: [firstFactorMinutes, -1] };
  const now = () => new Date((iat + elapsedSeconds) * 1_000);
  const fixture = clerkFixture(
    origin,
    "active",
    "emailflow",
    "user_email_flow",
    factorClaims,
    { iat, exp: iat + 3_600, now },
    { email: "old@example.test" },
  );
  const api = createApi(undefined, {
    database,
    productSettings: defaultProductSettings,
    workspaceOrigin: origin,
    emailChangeSignInWindowSeconds: windowSeconds,
    workspaceAuth: (accounts) =>
      createClerkWorkspaceAuth({ ...fixture.options, ...limits, now }, clerkFixtureProvider(fixture), accounts),
  });
  onTestFinished(() => api.close());
  await exchangeBrowserSession(api, fixture.browserToken);
  const accountBefore = await database.resolveAccount({ provider: "clerk", subject: fixture.subject });
  if (!accountBefore) throw new Error("Expected fixture account");
  const callEmail = (step: "change" | "verify", input: object, token?: string) =>
    injectPrivateRpc(api, { url: `${profilePath}/email/${step}`, token, input });
  return { callEmail, database, fixture, accountBefore };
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
    expect(fixture.emailOperations).toEqual([]);
  }
}, 30_000);

async function assertEmailCodeValidation(
  callEmail: Awaited<ReturnType<typeof setupEmailChange>>["callEmail"],
  token: string,
) {
  for (const [code, issueCode] of [
    ["000000", "incorrect"],
    [fixtureEmailChangeCodes.expired, "expired"],
  ]) {
    const bad = await callEmail("verify", { email: "new@example.test", code }, token);
    expect(bad.statusCode).toBe(400);
    expect(bad.json()).toMatchObject({
      json: { data: { code: "VALIDATION_ERROR", issues: [{ path: "code", code: issueCode }] } },
    });
  }
}

async function assertEmailOperationsAndAccount(
  database: Awaited<ReturnType<typeof setupEmailChange>>["database"],
  fixture: Awaited<ReturnType<typeof setupEmailChange>>["fixture"],
  accountBefore: Awaited<ReturnType<typeof setupEmailChange>>["accountBefore"],
) {
  expect(fixture.emailOperations).toEqual([
    "create:new@example.test",
    "prepare:new@example.test",
    "attempt:new@example.test",
    "attempt:new@example.test",
    "attempt:new@example.test",
    "primary:new@example.test",
    "delete:old@example.test",
  ]);
  expect(await database.resolveAccount({ provider: "clerk", subject: fixture.subject })).toEqual(accountBefore);
  expect([
    isPrivateRpcWritePath(`${profilePath}/email/change`),
    isPrivateRpcWritePath(`${profilePath}/email/verify`),
  ]).toEqual([true, true]);
}

test("changes the sign-in email inside the window and keeps the internal user ID unchanged", async () => {
  const { callEmail, database, fixture, accountBefore } = await setupEmailChange({
    windowSeconds: 600,
    firstFactorMinutes: 9,
    elapsedSeconds: 60,
  });
  expect((await callEmail("change", { email: "new@example.test" })).statusCode).toBe(401);
  expect((await callEmail("change", { email: "not-an-email" }, fixture.workspaceToken)).statusCode).toBe(400);
  const started = await callEmail("change", { email: "  New@Example.test " }, fixture.workspaceToken);
  expect([started.statusCode, started.json()]).toEqual([
    200,
    { json: { status: "verification-sent", email: "new@example.test" } },
  ]);
  await assertEmailCodeValidation(callEmail, fixture.workspaceToken);
  const completed = await callEmail(
    "verify",
    { email: "new@example.test", code: fixtureEmailChangeCodes.valid },
    fixture.workspaceToken,
  );
  expect([completed.statusCode, completed.json()]).toEqual([
    200,
    {
      json: {
        displayName: "",
        displayNameMaxLength: 80,
        email: "new@example.test",
        avatarUrl: null,
        linkedMethods: ["email"],
      },
    },
  ]);
  expect(completed.body).not.toContain(fixture.subject);
  expect(completed.body).not.toContain("idn_");
  await assertEmailOperationsAndAccount(database, fixture, accountBefore);
}, 30_000);
