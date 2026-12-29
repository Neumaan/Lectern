import { z } from "zod";

/** `refused` is the sign-up answer for every address the provider will not register, known or not. */
export type EmailCodeDelivery = "code-sent" | "not-approved" | "refused" | "unavailable";
export type EmailCodeVerification =
  | { kind: "signed-in"; sessionToken: string }
  | { kind: "second-factor"; secondFactor: SecondFactorChallenge }
  | { kind: "incorrect" | "expired" | "unavailable" };
/** A staff member's second factor: a code from their authenticator app or one of their backup codes. */
export type SecondFactorMethod = "authenticator" | "backup-code";
type SecondFactorVerification =
  | { kind: "signed-in"; sessionToken: string }
  | { kind: "incorrect" | "unavailable" };
/** The second-factor step of a staff sign-in. Customers never reach it. */
export type SecondFactorChallenge = {
  backupCodes: boolean;
  verify(method: SecondFactorMethod, code: string): Promise<SecondFactorVerification>;
};

/** The email-code sign-in challenge. Provider identifiers never leave this module. */
export type EmailChallenge = {
  start(email: string): Promise<EmailCodeDelivery>;
  resend(): Promise<EmailCodeDelivery>;
  verify(code: string): Promise<EmailCodeVerification>;
};

/** A sign-in attempt after its first factor, which may wait for a second factor. */
export type SecondFactorAttempt = {
  status: string | null;
  createdSessionId: string | null;
  supportedSecondFactors?: readonly { strategy: string }[] | null | undefined;
  attemptSecondFactor?:
    | ((params: { strategy: "totp" | "backup_code"; code: string }) => Promise<SecondFactorAttempt>)
    | undefined;
};

export type CodeAttempt = Promise<SecondFactorAttempt>;
type SignInAttempt = {
  status: string | null;
  supportedFirstFactors?: readonly { strategy: string; emailAddressId?: string }[] | null;
  prepareFirstFactor(params: { strategy: "email_code"; emailAddressId: string }): Promise<unknown>;
  attemptFirstFactor(params: { strategy: "email_code"; code: string }): CodeAttempt;
};

export type EmailChallengeClient = {
  client?:
    | { signIn: { create(params: { strategy: "email_code"; identifier: string }): Promise<SignInAttempt> } }
    | undefined;
  setActive(params: { session: string }): Promise<void>;
  signOut(callback: () => void): Promise<void>;
  session?: { getToken(): Promise<string | null> } | null | undefined;
};
export type SessionClient = Pick<EmailChallengeClient, "setActive" | "signOut" | "session">;

const providerErrorSchema = z.object({ errors: z.array(z.object({ code: z.string() })).min(1) });
const notApproved = new Set([
  "form_identifier_not_found",
  "not_allowed_access",
  "identifier_not_allowed_access",
  "user_banned",
]);
const needsNewCode = new Set(["verification_expired", "verification_failed"]);

export function providerError(error: unknown) {
  const parsed = providerErrorSchema.safeParse(error);
  return parsed.success ? parsed.data.errors[0]?.code : undefined;
}

/** Loads the provider client once, and again after a failed load. */
export function cachedClient<T>(load: () => Promise<T>) {
  let loading: Promise<T> | undefined;
  return async () => {
    loading ??= load();
    try {
      return await loading;
    } catch (error) {
      loading = undefined;
      throw error;
    }
  };
}

/** Maps provider failures to the typed delivery outcome the sign-in page shows. */
export async function deliver(
  send: () => Promise<unknown>,
  refusals: ReadonlySet<string> = notApproved,
  refusal: EmailCodeDelivery = "not-approved",
): Promise<EmailCodeDelivery> {
  try {
    await send();
    return "code-sent";
  } catch (error) {
    return refusals.has(providerError(error) ?? "") ? refusal : "unavailable";
  }
}

/**
 * Ends a provider session an earlier attempt left in this browser. The provider refuses a new attempt while one is
 * alive, and it stays alive when the workspace could not take the session over. The callback replaces the
 * provider's own redirect; without a session the provider client does nothing.
 */
export async function endEarlierSession(clerk: Pick<SessionClient, "signOut">) {
  await clerk.signOut(() => undefined);
}

export async function activate(
  clerk: SessionClient,
  session: string,
): Promise<{ kind: "signed-in"; sessionToken: string } | { kind: "unavailable" }> {
  await clerk.setActive({ session });
  const sessionToken = await clerk.session?.getToken();
  return sessionToken ? { kind: "signed-in", sessionToken } : { kind: "unavailable" };
}

/** Offers the second-factor step when the attempt waits for an authenticator-app code. */
export function secondFactorFor(attempt: SecondFactorAttempt, client: () => Promise<SessionClient>) {
  const offered = new Set(attempt.supportedSecondFactors?.map(({ strategy }) => strategy));
  const submit = attempt.attemptSecondFactor?.bind(attempt);
  if (attempt.status !== "needs_second_factor" || !offered.has("totp") || !submit) return undefined;
  return {
    backupCodes: offered.has("backup_code"),
    async verify(method, code) {
      try {
        const result = await submit({ strategy: method === "authenticator" ? "totp" : "backup_code", code });
        if (result.status !== "complete" || result.createdSessionId === null) return { kind: "unavailable" };
        return await activate(await client(), result.createdSessionId);
      } catch (error) {
        return { kind: providerError(error) === "form_code_incorrect" ? "incorrect" : "unavailable" };
      }
    },
  } satisfies SecondFactorChallenge;
}

/** Maps provider failures to the typed verification outcome the sign-in page shows. */
export async function verifyCode(
  attempt: () => CodeAttempt,
  client: () => Promise<SessionClient>,
): Promise<EmailCodeVerification> {
  try {
    const result = await attempt();
    const secondFactor = secondFactorFor(result, client);
    if (secondFactor) return { kind: "second-factor", secondFactor };
    if (result.status !== "complete" || result.createdSessionId === null) return { kind: "unavailable" };
    return await activate(await client(), result.createdSessionId);
  } catch (error) {
    const reason = providerError(error) ?? "";
    if (reason === "form_code_incorrect") return { kind: "incorrect" };
    return { kind: needsNewCode.has(reason) ? "expired" : "unavailable" };
  }
}

export function createEmailChallenge(load: () => Promise<EmailChallengeClient>): EmailChallenge {
  const client = cachedClient(load);
  let attempt: SignInAttempt | undefined;
  return {
    start(email) {
      attempt = undefined;
      return deliver(async () => {
        const clerk = await client();
        await endEarlierSession(clerk);
        const signIn = clerk.client?.signIn;
        if (signIn === undefined) throw new Error("The sign-in client is not ready.");
        attempt = await signIn.create({ strategy: "email_code", identifier: email });
      });
    },
    resend() {
      const current = attempt;
      const factor = current?.supportedFirstFactors?.find(({ strategy }) => strategy === "email_code");
      const emailAddressId = factor?.emailAddressId;
      if (current === undefined || emailAddressId === undefined) return Promise.resolve("unavailable");
      return deliver(() => current.prepareFirstFactor({ strategy: "email_code", emailAddressId }));
    },
    verify(code) {
      const current = attempt;
      if (current === undefined) return Promise.resolve({ kind: "unavailable" });
      return verifyCode(() => current.attemptFirstFactor({ strategy: "email_code", code }), client);
    },
  };
}
