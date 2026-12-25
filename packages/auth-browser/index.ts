/// <reference lib="dom" />

import {
  cachedClient,
  createEmailChallenge,
  type EmailChallenge,
  type EmailChallengeClient,
} from "./lib/email-challenge.ts";
import { createGoogleSignIn, type GoogleClient } from "./lib/google-sign-in.ts";

export type { EmailChallenge, EmailCodeDelivery, EmailCodeVerification } from "./lib/email-challenge.ts";

// The pinned SDK exposes this hook at runtime but omits it from its headless interface.
function hasRequestHook(clerk: object): clerk is {
  __internal_onBeforeRequest(hook: (request: RequestInit) => void): void;
} {
  return "__internal_onBeforeRequest" in clerk && typeof clerk.__internal_onBeforeRequest === "function";
}

async function loadClerk(publishableKey: string) {
  const { Clerk } = await import("@clerk/clerk-js/no-rhc");
  const clerk = new Clerk(publishableKey);
  if (!hasRequestHook(clerk)) throw new Error("The sign-in provider cannot enforce its request deadline.");
  clerk.__internal_onBeforeRequest((request) => {
    const deadline = AbortSignal.timeout(5000);
    request.signal = request.signal ? AbortSignal.any([request.signal, deadline]) : deadline;
  });
  await clerk.load({ telemetry: false });
  return clerk;
}

export function createClerkSignIn(
  publishableKey: string,
  callbackUrl: string,
  load: () => Promise<GoogleClient> = () => loadClerk(publishableKey),
) {
  const client = cachedClient(load);
  return {
    email: createClerkEmailChallenge(publishableKey, client),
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
  load: () => Promise<EmailChallengeClient> = () => loadClerk(publishableKey),
): EmailChallenge {
  return createEmailChallenge(load);
}
