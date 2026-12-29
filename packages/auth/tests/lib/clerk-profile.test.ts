import { expect, test } from "vitest";
import { clerkFixture } from "../../../../tests/fakes/clerk.ts";
import { createClerkWorkspaceAuth, type AccountDirectory } from "../../index.ts";
import {
  createAuthWithClerkBackend,
  origin,
  recordClerkRequests,
  session,
  registerTestAccounts,
} from "./clerk-test-helpers.ts";

const accounts = registerTestAccounts();

const firstGoogleUser = {
  id: "user_google_profile",
  primary_email_address_id: "idn_primary",
  image_url: "https://img.clerk.com/default.png",
  email_addresses: [
    { id: "idn_primary", email_address: "ada@example.test", verification: { status: "verified" } },
  ],
  external_accounts: [
    {
      id: "ext_google",
      provider: "oauth_google",
      first_name: " Ada ",
      last_name: " Lovelace ",
      avatar_url: "https://lh3.googleusercontent.com/a/ada-photo=s96-c",
      verification: { status: "verified" },
    },
  ],
};

const secondGoogleUser = {
  id: "user_google_profile",
  primary_email_address_id: "idn_unverified",
  email_addresses: [
    { id: "idn_unverified", email_address: "unverified@example.test", verification: { status: "unverified" } },
  ],
  external_accounts: [
    {
      id: "ext_bad_avatar",
      provider: "oauth_google",
      first_name: "Grace",
      avatar_url: "https://img.clerk.com/not-google.png",
      image_url: "http://lh3.googleusercontent.com/insecure.png",
      verification: { status: "verified" },
    },
  ],
};

const googleProfileResponses = () => [
  Response.json({ status: "active", user_id: "user_google_profile" }),
  Response.json(firstGoogleUser),
  Response.json({ status: "active", user_id: "user_google_profile" }),
  Response.json(secondGoogleUser),
];

test("reads a sanitized profile without provider identifiers and allows only Google avatar URLs", async () => {
  const { harness, requests } = recordClerkRequests(googleProfileResponses());
  const fixture = clerkFixture(origin, "active", "googleprofile", "user_google_profile");
  const auth = createAuthWithClerkBackend(accounts(), (token) => fixture.provider.verify(token));
  harness.install();
  try {
    const first = await auth.profile(`Bearer ${fixture.workspaceToken}`);
    expect(first).toEqual({
      email: "ada@example.test",
      avatarUrl: "https://lh3.googleusercontent.com/a/ada-photo=s96-c",
      linkedMethods: ["email", "google"],
      googleName: "Ada Lovelace",
    });
    for (const secret of ["user_google_profile", "idn_primary", "ext_google", "oauth_google", "img.clerk.com"]) {
      expect(JSON.stringify(first)).not.toContain(secret);
    }
    expect(await auth.profile(`Bearer ${fixture.workspaceToken}`)).toEqual({
      email: null,
      avatarUrl: null,
      linkedMethods: ["google"],
      googleName: "Grace",
    });
  } finally {
    harness.restore();
  }
  expect(requests[1]?.cacheControl).toBe("no-cache, no-store");
});

test("seeds the Google display name only on first provisioning", async () => {
  const fixture = clerkFixture(origin, "active", "seed", "user_seed_google", undefined, undefined, {
    email: "seed@example.test",
    google: { firstName: "Alan", lastName: "Turing", avatarUrl: "https://lh3.googleusercontent.com/a/alan" },
  });
  const seeded: string[] = [];
  const seededAccounts: AccountDirectory = {
    ...accounts(),
    seedDisplayName: (_account, name) => (seeded.push(name), Promise.resolve()),
  };
  const auth = createClerkWorkspaceAuth(
    { ...fixture.options, ...session, now: fixture.now },
    fixture.provider,
    seededAccounts,
  );
  await auth.exchange(`Bearer ${fixture.browserToken}`);
  await auth.exchange(`Bearer ${fixture.browserToken}`);
  expect(seeded).toEqual(["Alan Turing"]);
});
