import { providerSubjectSchema } from "../../index.ts";
import { expect, test } from "vitest";
import { clerkFixture, clerkFixtureProvider } from "../../../../tests/fakes/clerk.ts";
import { createClerkWorkspaceAuth } from "../../index.ts";
import { origin, registerTestAccounts, session } from "./clerk-test-helpers.ts";

const accounts = registerTestAccounts();
const iat = Date.parse("2026-12-28T12:00:00.000Z") / 1_000;
const now = () => new Date((iat + 120) * 1_000);
const subject = "user_reverify";

function createFixture(name: string, secondFactorAge: number) {
  return clerkFixture(
    origin,
    "active",
    name,
    subject,
    { iat, fva: [15, secondFactorAge] },
    {
      iat,
      exp: iat + 300,
      now,
    },
  );
}

test("staff reverification uses a fresh second factor for the current session and retains its original expiry", async () => {
  const staff = createFixture("staffreverify", 0);
  const other = createFixture("otherstaffreverify", 0);
  const stale = createFixture("stalestaffreverify", 30);
  const directory = accounts();
  await directory.provision({ provider: "clerk", subject: providerSubjectSchema.parse(staff.subject) });
  const provider = clerkFixtureProvider(staff, other, stale);
  const auth = createClerkWorkspaceAuth(
    {
      ...staff.options,
      ...session,
      now,
      isStaff: () => Promise.resolve(true),
      staffSecondFactorMaxAgeSeconds: 900,
    },
    provider,
    directory,
  );

  expect(await auth.reverify(`Bearer ${staff.workspaceToken}`, other.browserToken)).toBeUndefined();
  expect(await auth.reverify(`Bearer ${stale.workspaceToken}`, stale.browserToken)).toBeUndefined();
  expect(await auth.reverify(`Bearer ${staff.workspaceToken}`, staff.workspaceToken)).toBeUndefined();
  expect(staff.minted).toEqual([]);
  expect(stale.minted).toEqual([]);

  expect(await auth.reverify(`Bearer ${staff.workspaceToken}`, staff.browserToken)).toEqual({
    token: staff.workspaceToken,
    maxAgeSeconds: 180,
  });
  expect(staff.minted).toEqual([180]);
  staff.setSessionStatus("revoked");
  expect(await auth.reverify(`Bearer ${staff.workspaceToken}`, staff.browserToken)).toBeUndefined();
  expect(staff.minted).toEqual([180]);
});
