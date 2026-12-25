/// <reference lib="dom" />

import {
  cachedClient,
  createEmailChallenge,
  type EmailChallenge,
  type EmailChallengeClient,
} from "./lib/email-challenge.ts";
import { createGoogleSignIn, type GoogleClient } from "./lib/google-sign-in.ts";

export type { EmailChallenge, EmailCodeDelivery, EmailCodeVerification } from "./lib/email-challenge.ts";

async function loadClerk(publishableKey: string) {
  const { Clerk } = await import("@clerk/clerk-js/no-rhc");
  const clerk = new Clerk(publishableKey);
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
