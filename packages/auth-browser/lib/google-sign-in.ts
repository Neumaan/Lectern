import { activate, providerError, secondFactorFor } from "./email-challenge.ts";
import type { EmailChallengeClient, SecondFactorAttempt, SecondFactorChallenge } from "./email-challenge.ts";

export type GoogleSignInProblem = "google-not-approved" | "cancelled" | "unavailable";
type GoogleSignInResult =
  | { kind: "signed-in"; sessionToken: string }
  | { kind: "second-factor"; secondFactor: SecondFactorChallenge }
  | { kind: GoogleSignInProblem };
export type GoogleSignIn = {
  start(): Promise<"redirecting" | GoogleSignInProblem>;
  complete(): Promise<GoogleSignInResult>;
};

export type GoogleClient = EmailChallengeClient & {
  client?:
    | {
        signIn: {
          authenticateWithRedirect(params: {
            strategy: "oauth_google";
            redirectUrl: string;
            redirectUrlComplete: string;
          }): Promise<void>;
          reload(): Promise<{
            status: string | null;
            createdSessionId: string | null;
            supportedSecondFactors?: SecondFactorAttempt["supportedSecondFactors"];
            attemptSecondFactor?: SecondFactorAttempt["attemptSecondFactor"];
            firstFactorVerification: {
              strategy: string | null;
              status: string | null;
              error: { code: string } | null;
            };
          }>;
        };
      }
    | undefined;
};

function googleProblem(code: string | undefined): GoogleSignInProblem {
  if (code === "oauth_access_denied") return "cancelled";
  if (
    ["external_account_not_found", "not_allowed_access", "identifier_not_allowed_access", "user_banned"].includes(
      code ?? "",
    )
  ) {
    return "google-not-approved";
  }
  return "unavailable";
}

export function createGoogleSignIn(load: () => Promise<GoogleClient>, callbackUrl: string): GoogleSignIn {
  return {
    async start() {
      try {
        const signIn = (await load()).client?.signIn;
        if (!signIn) return "unavailable";
        await signIn.authenticateWithRedirect({
          strategy: "oauth_google",
          redirectUrl: callbackUrl,
          redirectUrlComplete: callbackUrl,
        });
        return "redirecting";
      } catch (error) {
        return googleProblem(providerError(error));
      }
    },
    async complete() {
      try {
        const clerk = await load();
        const attempt = await clerk.client?.signIn.reload();
        if (attempt === undefined || attempt.firstFactorVerification.strategy !== "oauth_google") {
          return { kind: "unavailable" };
        }
        const verification = attempt.firstFactorVerification;
        if (verification.status === "transferable") return { kind: "google-not-approved" };
        const secondFactor = secondFactorFor(attempt, load);
        if (secondFactor) return { kind: "second-factor", secondFactor };
        if (attempt.status !== "complete" || !attempt.createdSessionId) {
          return { kind: googleProblem(verification.error?.code) };
        }
        return await activate(clerk, attempt.createdSessionId);
      } catch (error) {
        return { kind: googleProblem(providerError(error)) };
      }
    },
  };
}
