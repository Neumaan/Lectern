/** A new address the restricted instance lets register, as an invitation would. It refuses every other one. */
export const newCustomer = "new@lectern.test";

type Reply = { status: number; json: unknown };
/** What the sign-up routes borrow from the Frontend API fake they extend. `existing` addresses have accounts. */
export type SignUpHost = {
  codes: { valid: string; expired: string };
  existing: readonly string[];
  unreachable: string;
  refuse(status: number, code: string): Reply;
  verification(status: string): unknown;
  client(): object;
  /** Makes the new session the client's active one. */
  signIn(): void;
};

/** Clerk's sign-up attempts on a restricted instance, as Frontend API routes keyed by method and path. */
export function signUpRoutes(host: SignUpHost) {
  let registered = false;
  const step = (complete: boolean): Reply => {
    const attempt = {
      object: "sign_up_attempt",
      id: "sua_fixture",
      status: complete ? "complete" : "missing_requirements",
      unverified_fields: complete ? [] : ["email_address"],
      verifications: { email_address: host.verification(complete ? "verified" : "unverified") },
      email_address: newCustomer,
      created_session_id: complete ? "sess_fixture" : null,
      created_user_id: complete ? "user_fixture" : null,
    };
    return { status: 200, json: { response: attempt, client: { ...host.client(), sign_up: attempt } } };
  };
  const signUps = "POST /v1/client/sign_ups";
  return {
    [signUps]: ({ form }: { form: URLSearchParams }) => {
      const email = form.get("email_address") ?? "";
      if (email === host.unreachable) return host.refuse(503, "internal_clerk_error");
      const known = host.existing.includes(email) || (registered && email === newCustomer);
      if (known) return host.refuse(422, "form_identifier_exists");
      return email === newCustomer ? step(false) : host.refuse(403, "sign_up_mode_restricted");
    },
    [`${signUps}/sua_fixture/prepare_verification`]: () => step(false),
    [`${signUps}/sua_fixture/attempt_verification`]: ({ form }: { form: URLSearchParams }) => {
      const code = form.get("code");
      if (code === host.codes.expired) return host.refuse(422, "verification_expired");
      if (code !== host.codes.valid) return host.refuse(422, "form_code_incorrect");
      registered = true;
      host.signIn();
      return step(true);
    },
  };
}
