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

const callbackUrl = "https://workspace.lectern.test/sign-in/google";
type Attempt = {
  status: string | null;
  createdSessionId: string | null;
  supportedSecondFactors?: { strategy: string }[];
  attemptSecondFactor?: (params: { strategy: string; code: string }) => Promise<Attempt>;
  firstFactorVerification: { strategy: string | null; status: string | null; error: { code: string } | null };
};

/** A provider client whose Google redirect and callback reload answer as given, recording each redirect. */
function googleClient(options: { redirect?: () => Promise<void>; reload?: () => Promise<Attempt> }) {
  const { clerk, calls } = clerkBrowserFixture();
  const redirects: unknown[] = [];
  const signIn = {
    ...clerk.client.signIn,
    authenticateWithRedirect(params: unknown) {
      redirects.push(params);
      return options.redirect?.() ?? Promise.resolve();
    },
    reload: options.reload ?? (() => Promise.reject(new Error("no Google attempt"))),
  };
  // The session getter reads the session that setActive made current, so it must not be copied by spreading.
  const client = {
    client: { signIn },
    setActive: (params: { session: string }) => clerk.setActive(params),
    signOut: (callback: () => void) => clerk.signOut(callback),
    get session() {
      return clerk.session;
    },
  };
  const { google } = createClerkSignIn("pk_test_invalid", callbackUrl, { deadlineMs: 1500 }, () =>
    Promise.resolve(client),
  );
  return { google, calls, redirects };
}

function googleAttempt(
  attempt: Partial<Attempt> & { verification?: Partial<Attempt["firstFactorVerification"]> },
) {
  const { verification, ...rest } = attempt;
  return () =>
    Promise.resolve({
      status: "needs_first_factor",
      createdSessionId: null,
      ...rest,
      firstFactorVerification: { strategy: "oauth_google", status: "failed", error: null, ...verification },
    });
}

const providerFailure = (code: string) => () => Promise.reject({ errors: [{ code }] });

test("sends the browser to Google with the workspace callback for both redirects", async () => {
  const { google, redirects } = googleClient({});
  expect(await google.start()).toBe("redirecting");
  expect(redirects).toEqual([
    { strategy: "oauth_google", redirectUrl: callbackUrl, redirectUrlComplete: callbackUrl },
  ]);
});

test("ends a leftover provider session before the browser goes to Google", async () => {
  const { google, calls, redirects } = googleClient({
    reload: googleAttempt({ status: "complete", createdSessionId: "sess_fixture" }),
  });
  await google.complete();
  expect(await google.start()).toBe("redirecting");
  expect([calls, redirects.length]).toEqual([["activate:sess_fixture", "sign-out:sess_fixture"], 1]);
});

test("maps a refused Google redirect to the problem the sign-in page shows", async () => {
  const outcome = (redirect: () => Promise<void>) => googleClient({ redirect }).google.start();
  expect(await outcome(providerFailure("oauth_access_denied"))).toBe("cancelled");
  expect(await outcome(providerFailure("not_allowed_access"))).toBe("google-not-approved");
  expect(await outcome(providerFailure("form_param_missing"))).toBe("unavailable");
  expect(await outcome(() => Promise.reject(new TypeError("Failed to fetch")))).toBe("unavailable");
});

test("reports Google unavailable when the provider client has no sign-in resource", async () => {
  const { clerk } = clerkBrowserFixture();
  const { google } = createClerkSignIn("pk_test_invalid", callbackUrl, { deadlineMs: 1500 }, () =>
    Promise.resolve({ ...clerk, client: undefined }),
  );
  expect(await google.start()).toBe("unavailable");
  expect(await google.complete()).toEqual({ kind: "unavailable" });
});

test("activates the session of a completed Google attempt", async () => {
  const { google, calls } = googleClient({
    reload: googleAttempt({
      status: "complete",
      createdSessionId: "sess_google",
      verification: { status: "verified" },
    }),
  });
  expect(await google.complete()).toEqual({ kind: "signed-in", sessionToken: "browser-session" });
  expect(calls).toEqual(["activate:sess_google"]);
});

test("maps each unfinished Google attempt to the problem the sign-in page shows", async () => {
  const outcome = async (reload: () => Promise<Attempt>) => {
    const { google, calls } = googleClient({ reload });
    const result = await google.complete();
    expect(calls).toEqual([]);
    return result.kind;
  };
  // A transferable attempt needs the sign-up resource, which this client lacks.
  expect(await outcome(googleAttempt({ verification: { status: "transferable" } }))).toBe("unavailable");
  expect(await outcome(googleAttempt({ verification: { error: { code: "oauth_access_denied" } } }))).toBe(
    "cancelled",
  );
  expect(await outcome(googleAttempt({ verification: { error: { code: "user_banned" } } }))).toBe(
    "google-not-approved",
  );
  expect(await outcome(googleAttempt({ verification: { error: null } }))).toBe("unavailable");
  expect(
    await outcome(
      googleAttempt({ status: "complete", createdSessionId: null, verification: { status: "verified" } }),
    ),
  ).toBe("unavailable");
  expect(await outcome(providerFailure("external_account_not_found"))).toBe("google-not-approved");
  expect(await outcome(() => Promise.reject(new TypeError("Failed to fetch")))).toBe("unavailable");
});

test("a staff Google sign-in completes its second factor before activating the session", async () => {
  const submitted: unknown[] = [];
  const complete = googleAttempt({ status: "complete", createdSessionId: "sess_staff" });
  const reload = googleAttempt({
    status: "needs_second_factor",
    supportedSecondFactors: [{ strategy: "totp" }],
    verification: { status: "verified" },
    attemptSecondFactor(params) {
      submitted.push(params);
      return complete();
    },
  });
  const { google, calls } = googleClient({ reload });
  const result = await google.complete();
  if (result.kind !== "second-factor") throw new Error(`Expected the second-factor step, got ${result.kind}.`);
  expect([result.secondFactor.backupCodes, calls]).toEqual([false, []]);
  const signedIn = await result.secondFactor.verify("authenticator", "135790");
  expect(signedIn).toEqual({ kind: "signed-in", sessionToken: "browser-session" });
  expect([submitted, calls]).toEqual([[{ strategy: "totp", code: "135790" }], ["activate:sess_staff"]]);
});
