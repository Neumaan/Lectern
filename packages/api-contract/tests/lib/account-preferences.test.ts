import { expect, test } from "vitest";
import { createPrivateAccountClient, privateAccountContract, privateRpcPrefix } from "../../index.ts";

const { preferences, profile } = privateAccountContract.account;

function defined<T>(schema: T | undefined): T {
  if (schema === undefined) throw new Error("The procedure declares no schema.");
  return schema;
}

const savedPreferences = {
  theme: "dark",
  deckLanguage: "en-US",
  regionalLocale: "en-GB",
  timeZone: "Europe/London",
  personalInstructions: "Keep slides short.",
  deckLanguages: { fallback: "en-US", offered: ["en-US"] },
  personalInstructionsMaxLength: 2000,
};

const savedProfile = {
  displayName: "Ada",
  displayNameMaxLength: 80,
  email: "ada@lectern.test",
  avatarUrl: "https://lh3.googleusercontent.com/a/ada=s96-c",
  linkedMethods: ["email", "google"],
};

test("the client posts each account procedure to the path its contract route declares", async () => {
  const requests: string[] = [];
  const replies = [savedPreferences, savedProfile, { status: "verification-sent", email: "new@lectern.test" }];
  const client = createPrivateAccountClient({
    origin: "https://app.lectern.test/",
    deadlineMs: 5_000,
    transport: (request) => {
      requests.push(`${request.method} ${new URL(request.url).pathname}`);
      return Promise.resolve(Response.json({ json: replies.shift() }));
    },
  });
  expect(await client.account.preferences.get({ browserTimeZone: "Europe/London" })).toEqual(savedPreferences);
  expect(await client.account.profile.update({ displayName: "Ada" })).toEqual(savedProfile);
  expect(await client.account.profile.email.change({ email: "new@lectern.test" })).toEqual({
    status: "verification-sent",
    email: "new@lectern.test",
  });
  const declared = [preferences.get, profile.update, profile.email.change].map(
    (procedure) => `${procedure["~orpc"].route.method} ${procedure["~orpc"].route.path}`,
  );
  expect(requests).toEqual(declared);
  expect(declared).toEqual([
    `POST ${privateRpcPrefix}/account/preferences/get`,
    `POST ${privateRpcPrefix}/account/profile/update`,
    `POST ${privateRpcPrefix}/account/profile/email/change`,
  ]);
});

test("the client cancels a call that outlives its deadline", async () => {
  const client = createPrivateAccountClient({
    origin: "https://app.lectern.test",
    deadlineMs: 5,
    transport: (request) =>
      new Promise((_resolve, reject) => {
        request.signal.addEventListener("abort", () => reject(request.signal.reason));
      }),
  });
  await expect(client.account.preferences.get({})).rejects.toMatchObject({ name: "TimeoutError" });
});

test("preference updates are partial, strict and carry only browser hints beside saved fields", () => {
  const update = defined(preferences.update["~orpc"].inputSchema);
  expect(update.parse({ theme: "light", browserLocale: "fr-FR" })).toEqual({
    theme: "light",
    browserLocale: "fr-FR",
  });
  expect(update.parse({})).toEqual({});
  expect(update.safeParse({ theme: "sepia" }).success).toBe(false);
  expect(update.safeParse({ timeZone: "Mars/Olympus" }).success).toBe(false);
  expect(update.safeParse({ displayName: "Ada" }).success).toBe(false);
  const read = defined(preferences.get["~orpc"].inputSchema);
  expect(read.parse(undefined)).toBeUndefined();
  expect(read.safeParse({ theme: "dark" }).success).toBe(false);
  const output = defined(preferences.get["~orpc"].outputSchema);
  expect(output.parse(savedPreferences)).toEqual(savedPreferences);
  expect(output.safeParse({ ...savedPreferences, personalInstructionsMaxLength: undefined }).success).toBe(false);
});

test("a profile shows only a Google-hosted HTTPS avatar and the known sign-in methods", () => {
  const output = defined(profile.get["~orpc"].outputSchema);
  expect(output.parse({ ...savedProfile, email: null, avatarUrl: null })).toEqual({
    ...savedProfile,
    email: null,
    avatarUrl: null,
  });
  for (const avatarUrl of [
    "http://lh3.googleusercontent.com/a/ada",
    "https://img.clerk.com/ada.png",
    "https://lh3.googleusercontent.com.evil.test/a",
    "not a url",
  ]) {
    expect(output.safeParse({ ...savedProfile, avatarUrl }).success).toBe(false);
  }
  expect(output.safeParse({ ...savedProfile, userId: "user_1" }).success).toBe(false);
  expect(output.safeParse({ ...savedProfile, linkedMethods: ["github"] }).success).toBe(false);
  expect(defined(profile.update["~orpc"].inputSchema).parse({ displayName: "  Ada  " })).toEqual({
    displayName: "Ada",
  });
});

test("an email change trims the address and bounds the address and code", () => {
  const change = defined(profile.email.change["~orpc"].inputSchema);
  expect(change.parse({ email: " new@lectern.test " })).toEqual({ email: "new@lectern.test" });
  expect(change.safeParse({ email: "not-an-email" }).success).toBe(false);
  expect(change.safeParse({ email: `${"a".repeat(310)}@lectern.test` }).success).toBe(false);
  const verify = defined(profile.email.verify["~orpc"].inputSchema);
  expect(verify.parse({ email: "new@lectern.test", code: " 424242 " })).toEqual({
    email: "new@lectern.test",
    code: "424242",
  });
  expect(verify.safeParse({ email: "new@lectern.test", code: "" }).success).toBe(false);
  expect(verify.safeParse({ email: "new@lectern.test", code: "1".repeat(17) }).success).toBe(false);
  const sent = defined(profile.email.change["~orpc"].outputSchema);
  expect(sent.safeParse({ status: "sent", email: "new@lectern.test" }).success).toBe(false);
});
