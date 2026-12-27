import { expect, test } from "vitest";
import { clerkBrowserFixture } from "../../../../tests/fakes/clerk-browser.ts";
import { createClerkSignIn } from "../../index.ts";

test("a Google callback cannot activate a completed email-code attempt", async () => {
  const { clerk, calls } = clerkBrowserFixture();
  const signIn = {
    ...clerk.client.signIn,
    authenticateWithRedirect: () => Promise.resolve(),
    reload: () =>
      Promise.resolve({
        status: "complete",
        createdSessionId: "sess_fixture",
        firstFactorVerification: { strategy: "email_code", status: "verified", error: null },
      }),
  };
  const { google } = createClerkSignIn(
    "pk_test_invalid",
    "https://workspace.lectern.test/sign-in/google",
    { deadlineMs: 1500 },
    () => Promise.resolve({ ...clerk, client: { signIn } }),
  );
  expect(await google.complete()).toEqual({ kind: "unavailable" });
  expect(calls).toEqual([]);
});
