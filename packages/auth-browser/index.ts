/// <reference lib="dom" />

import {
  cachedClient,
  createEmailChallenge,
  type EmailChallenge,
  type EmailChallengeClient,
} from "./lib/email-challenge.ts";
import { createEmailSignUp, type EmailSignUpClient } from "./lib/email-sign-up.ts";
import { createGoogleSignIn, type GoogleClient } from "./lib/google-sign-in.ts";
import { createInvitationSignUp, type InvitationClient } from "./lib/invitation-sign-up.ts";
import { boundRequestBy } from "./lib/request-deadline.ts";
import { createSecondFactorReverification } from "./lib/second-factor-reverification.ts";

export type { EmailChallenge, EmailCodeDelivery, EmailCodeVerification } from "./lib/email-challenge.ts";
export type { SecondFactorChallenge, SecondFactorMethod } from "./lib/email-challenge.ts";
export type { AcceptInvitation } from "./lib/invitation-sign-up.ts";

/** Digits in the one-time code the provider emails. Sign-in copy names it through `{codeLength}`. */
export const emailCodeLength = 6;
/** Digits in the code a staff member's authenticator app shows. */
export const authenticatorCodeLength = 6;

// The pinned SDK exposes this hook at runtime but omits it from its headless interface.
function hasRequestHook(clerk: object): clerk is {
  __internal_onBeforeRequest(hook: (request: RequestInit) => void): void;
} {
  return "__internal_onBeforeRequest" in clerk && typeof clerk.__internal_onBeforeRequest === "function";
}

/**
 * How the browser bounds each request to the provider. `deadlineMs` is the deployment's `signInClerkDeadlineMs`
 * limit; `timeout` makes the signal that enforces it, `AbortSignal.timeout` unless the caller supplies one.
 */
export type ProviderRequests = { deadlineMs: number; timeout?: (ms: number) => AbortSignal };

async function loadClerk(
  publishableKey: string,
  requests: ProviderRequests,
  mode: "sign-in" | "reverification" = "sign-in",
) {
  const { Clerk } = await import("@clerk/clerk-js/no-rhc");
  const clerk = new Clerk(publishableKey);
  if (!hasRequestHook(clerk)) throw new Error("The sign-in provider cannot enforce its request deadline.");
  clerk.__internal_onBeforeRequest(boundRequestBy(requests.deadlineMs, requests.timeout));
  await clerk.load({
    telemetry: false,
    ...(mode === "reverification"
      ? { polling: false, touchSession: false, selectInitialSession: () => null }
      : {}),
  });
  return clerk;
}

/** Verifies an authenticator code on the current provider session and returns a fresh browser proof. */
export function createClerkSecondFactorReverification(publishableKey: string, requests: ProviderRequests) {
  const load = cachedClient(() => loadClerk(publishableKey, requests, "reverification"));
  return createSecondFactorReverification(async () => {
    const { client } = await load();
    // Reverify the provider's selected session without activating its script-readable cookie.
    return client?.signedInSessions.find((session) => session.id === client.lastActiveSessionId);
  });
}

/**
 * Sign-in and sign-up share one provider client. `requests` bounds every request to the provider by the
 * deployment's `signInClerkDeadlineMs` limit.
 */
export function createClerkSignIn(
  publishableKey: string,
  callbackUrl: string,
  requests: ProviderRequests,
  load: () => Promise<GoogleClient & EmailSignUpClient & InvitationClient> = () =>
    loadClerk(publishableKey, requests),
) {
  const client = cachedClient(load);
  return {
    email: createClerkEmailChallenge(publishableKey, requests, client),
    google: createGoogleSignIn(client, callbackUrl),
    signUp: createEmailSignUp(client),
    acceptInvitation: createInvitationSignUp(client),
  };
}

export type { GoogleSignIn, GoogleSignInProblem } from "./lib/google-sign-in.ts";

/**
 * The browser side of sign-in. Loads Clerk's browser client on first use, without remotely hosted code or
 * telemetry. Server-side session checks live in `@acme/auth`.
 */
export function createClerkEmailChallenge(
  publishableKey: string,
  requests: ProviderRequests,
  load: () => Promise<EmailChallengeClient> = () => loadClerk(publishableKey, requests),
): EmailChallenge {
  return createEmailChallenge(load);
}
