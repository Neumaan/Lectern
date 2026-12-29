import { cachedClient, deliver, endEarlierSession, verifyCode } from "./email-challenge.ts";
import type { CodeAttempt, EmailChallenge, SessionClient } from "./email-challenge.ts";

type SignUpAttempt = {
  prepareEmailAddressVerification(params: { strategy: "email_code" }): Promise<unknown>;
  attemptEmailAddressVerification(params: { code: string }): CodeAttempt;
};

export type EmailSignUpClient = SessionClient & {
  client?: { signUp?: { create(params: { emailAddress: string }): Promise<SignUpAttempt> } } | undefined;
};

/**
 * The provider's answers for an address it will not register: a closed or restricted instance, a blocked address,
 * or an address that already has an account. They share one refusal, so the page never says which applied.
 */
export const refusals = new Set([
  "sign_up_mode_restricted",
  "sign_up_restricted_waitlist",
  "not_allowed_to_sign_up",
  "not_allowed_access",
  "identifier_not_allowed_access",
  "form_identifier_exists",
  "user_banned",
]);

/** The email-code sign-up. The provider's access setting decides who may register; Lectern adds no rule of its own. */
export function createEmailSignUp(load: () => Promise<EmailSignUpClient>): EmailChallenge {
  const client = cachedClient(load);
  let attempt: SignUpAttempt | undefined;
  const sendCode = (current: SignUpAttempt) => current.prepareEmailAddressVerification({ strategy: "email_code" });
  const register = async (email: string) => {
    const clerk = await client();
    await endEarlierSession(clerk);
    const signUp = clerk.client?.signUp;
    if (signUp === undefined) throw new Error("The sign-up client is not ready.");
    const created = await signUp.create({ emailAddress: email });
    await sendCode(created);
    attempt = created;
  };
  return {
    start(email) {
      attempt = undefined;
      return deliver(() => register(email), refusals, "refused");
    },
    resend() {
      const current = attempt;
      if (current === undefined) return Promise.resolve("unavailable");
      return deliver(() => sendCode(current), refusals, "refused");
    },
    verify(code) {
      const current = attempt;
      if (current === undefined) return Promise.resolve({ kind: "unavailable" });
      return verifyCode(() => current.attemptEmailAddressVerification({ code }), client);
    },
  };
}
