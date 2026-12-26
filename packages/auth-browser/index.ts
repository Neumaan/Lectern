/// <reference lib="dom" />

import {
  cachedClient,
  createEmailChallenge,
  type EmailChallenge,
  type EmailChallengeClient,
} from "./lib/email-challenge.ts";
import { createGoogleSignIn, type GoogleClient } from "./lib/google-sign-in.ts";
import { boundRequestBy } from "./lib/request-deadline.ts";
export { boundRequestBy };

export type { EmailChallenge, EmailCodeDelivery, EmailCodeVerification } from "./lib/email-challenge.ts";

/** Digits in the one-time code the provider emails. Sign-in copy names it through `{codeLength}`. */
export const emailCodeLength = 6;

// The pinned SDK exposes this hook at runtime but omits it from its headless interface.
function hasRequestHook(clerk: object): clerk is {
  __internal_onBeforeRequest(hook: (request: RequestInit) => void): void;
} {
  return "__internal_onBeforeRequest" in clerk && typeof clerk.__internal_onBeforeRequest === "function";
}

async function loadClerk(publishableKey: string, deadlineMs: number) {
  const { Clerk } = await import("@clerk/clerk-js/no-rhc");
  const clerk = new Clerk(publishableKey);
  if (!hasRequestHook(clerk)) throw new Error("The sign-in provider cannot enforce its request deadline.");
  clerk.__internal_onBeforeRequest(boundRequestBy(deadlineMs));
  await clerk.load({ telemetry: false });
  return clerk;
}

/** `deadlineMs` bounds every request to the provider: the deployment's `clerk.deadlineMs` provider setting. */
export function createClerkSignIn(
  publishableKey: string,
  callbackUrl: string,
  deadlineMs: number,
  load: () => Promise<GoogleClient> = () => loadClerk(publishableKey, deadlineMs),
) {
  const client = cachedClient(load);
  return {
    email: createClerkEmailChallenge(publishableKey, deadlineMs, client),
    google: createGoogleSignIn(client, callbackUrl),
  };
}

export type { GoogleSignIn, GoogleSignInProblem } from "./lib/google-sign-in.ts";

/**
 * The browser side of sign-in. Loads Clerk's browser client on first use, without remotely hosted code or
 * telemetry. Server-side session checks live in `@acme/auth`.
 */
export function createClerkEmailChallenge(
  publishableKey: string,
  deadlineMs: number,
  load: () => Promise<EmailChallengeClient> = () => loadClerk(publishableKey, deadlineMs),
): EmailChallenge {
  return createEmailChallenge(load);
}
