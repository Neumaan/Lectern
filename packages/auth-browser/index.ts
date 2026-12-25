/// <reference lib="dom" />

import { createEmailChallenge, type EmailChallenge, type EmailChallengeClient } from "./lib/email-challenge.ts";

export type { EmailChallenge, EmailCodeDelivery, EmailCodeVerification } from "./lib/email-challenge.ts";

async function loadClerk(publishableKey: string): Promise<EmailChallengeClient> {
  const { Clerk } = await import("@clerk/clerk-js/no-rhc");
  const clerk = new Clerk(publishableKey);
  await clerk.load({ telemetry: false });
  return clerk;
}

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
