import { expect, test } from "vitest";
import { combinedEmailHandlers, createFixtureEmailStore, fixtureEmailChangeCodes } from "./clerk-emails.ts";

const subject = "user_emails";
const reachable = () => false;
const primaryId = "idn_emails_email";

test("the Clerk user starts with one verified primary address, or none, as the profile says", () => {
  expect(createFixtureEmailStore("emails", subject, reachable).buildUser()).toEqual({
    id: subject,
    primary_email_address_id: primaryId,
    email_addresses: [
      { id: primaryId, email_address: "user_emails@example.test", verification: { status: "verified" } },
    ],
    external_accounts: [],
  });
  const unverified = createFixtureEmailStore("emails", subject, reachable, {
    email: "pending@lectern.test",
    emailVerified: false,
  });
  expect(unverified.buildUser().email_addresses).toEqual([
    { id: primaryId, email_address: "pending@lectern.test", verification: { status: "unverified" } },
  ]);
  const store = createFixtureEmailStore("emails", subject, reachable);
  store.setUserProfile({ email: null });
  expect(store.buildUser()).toMatchObject({ primary_email_address_id: null, email_addresses: [] });
});

test("a linked Google account reports its name, avatar and verification as Clerk external accounts do", () => {
  const google = { firstName: "Ada", lastName: null, avatarUrl: "https://img.clerk.com/ada", verified: false };
  const store = createFixtureEmailStore("emails", subject, reachable, { google });
  expect(store.buildUser().external_accounts).toEqual([
    {
      id: "ext_emails_google",
      provider: "oauth_google",
      first_name: "Ada",
      last_name: null,
      avatar_url: "https://img.clerk.com/ada",
      verification: { status: "unverified" },
    },
  ]);
  store.setUserProfile({ google: {} });
  expect(store.buildUser().external_accounts).toMatchObject([
    { first_name: null, last_name: null, avatar_url: null, verification: { status: "verified" } },
  ]);
});

test("a new address is verified by code, made primary, and then the old one can be removed", async () => {
  const store = createFixtureEmailStore("emails", subject, reachable);
  expect(await store.createEmailAddress(subject, "  Next@Lectern.TEST ")).toEqual({
    ok: true,
    id: "idn_emails_email_1",
  });
  const added = "idn_emails_email_1";
  expect(await store.updateEmailAddress(added, { primary: true })).toBe(false);
  expect(await store.prepareEmailVerification(added)).toEqual({ ok: true });
  expect(await store.attemptEmailVerification(added, "000000")).toBe("incorrect");
  expect(await store.attemptEmailVerification(added, fixtureEmailChangeCodes.expired)).toBe("expired");
  expect(await store.attemptEmailVerification(added, fixtureEmailChangeCodes.valid)).toBe("verified");
  expect(await store.deleteEmailAddress(primaryId)).toBe(false);
  expect(await store.updateEmailAddress(added, { primary: true })).toBe(true);
  expect(await store.deleteEmailAddress(primaryId)).toBe(true);
  expect(store.buildUser()).toMatchObject({
    primary_email_address_id: added,
    email_addresses: [{ id: added, email_address: "next@lectern.test", verification: { status: "verified" } }],
  });
  expect(store.emailOperations).toEqual([
    "create:next@lectern.test",
    "prepare:next@lectern.test",
    "attempt:next@lectern.test",
    "attempt:next@lectern.test",
    "attempt:next@lectern.test",
    "primary:next@lectern.test",
    "delete:user_emails@example.test",
  ]);
});

test("Clerk rejects an address the user already has, and refuses another user or an outage", async () => {
  let down = false;
  const store = createFixtureEmailStore("emails", subject, () => down);
  expect(await store.createEmailAddress(subject, "USER_EMAILS@example.test")).toEqual({
    ok: false,
    reason: "rejected",
  });
  expect(await store.createEmailAddress("user_other", "other@lectern.test")).toEqual({
    ok: false,
    reason: "unavailable",
  });
  down = true;
  expect(await store.createEmailAddress(subject, "late@lectern.test")).toEqual({
    ok: false,
    reason: "unavailable",
  });
  expect(await store.prepareEmailVerification(primaryId)).toEqual({ ok: false, reason: "unavailable" });
  expect(await store.attemptEmailVerification(primaryId, fixtureEmailChangeCodes.valid)).toBe("unavailable");
  expect(await store.updateEmailAddress(primaryId, { primary: true })).toBe(false);
  expect(store.emailOperations).toEqual([]);
});

test("the combined provider routes each call to the session that owns the user or address", async () => {
  const owner = createFixtureEmailStore("owner", "user_owner", reachable);
  const handlers = combinedEmailHandlers(
    (id) => (id === "user_owner" ? { provider: owner } : undefined),
    (emailId) => (emailId.startsWith("idn_owner_") ? { provider: owner } : undefined),
  );
  expect(await handlers.createEmailAddress("user_owner", "added@lectern.test")).toEqual({
    ok: true,
    id: "idn_owner_email_1",
  });
  expect(await handlers.prepareEmailVerification("idn_owner_email_1")).toEqual({ ok: true });
  expect(await handlers.attemptEmailVerification("idn_owner_email_1", fixtureEmailChangeCodes.valid)).toBe(
    "verified",
  );
  expect(await handlers.updateEmailAddress("idn_owner_email_1", { primary: true })).toBe(true);
  expect(await handlers.deleteEmailAddress("idn_owner_email")).toBe(true);
  const missing = "idn_stranger_email";
  expect(await handlers.createEmailAddress("user_stranger", "x@lectern.test")).toEqual({
    ok: false,
    reason: "unavailable",
  });
  expect(await handlers.prepareEmailVerification(missing)).toEqual({ ok: false, reason: "unavailable" });
  expect(await handlers.attemptEmailVerification(missing, fixtureEmailChangeCodes.valid)).toBe("unavailable");
  expect(await handlers.updateEmailAddress(missing, { primary: true })).toBe(false);
  expect(await handlers.deleteEmailAddress(missing)).toBe(false);
});
