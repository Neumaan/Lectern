/** A new address the restricted instance lets register. It refuses every other one. */
export const newCustomer = "new@lectern.test";

/** Invitation tickets the offline Clerk Frontend API accepts or refuses. */
export const invitationTickets = {
  valid: "fixture-invitation-valid",
  used: "fixture-invitation-used",
  expired: "fixture-invitation-expired",
} as const;

type Reply = { status: number; json: unknown };
/** What the sign-up routes borrow from the Frontend API fake they extend. `existing` addresses have accounts. */
export type SignUpHost = {
  codes: { valid: string; expired: string };
  existing: readonly string[];
  unreachable: string;
  refuse(status: number, code: string): Reply;
  verification(status: string): object;
  client(): object;
  /** Makes the new session the client's active one. */
  signIn(): void;
};

function invitationError(ticket: string | null, registered: boolean) {
  if (ticket === invitationTickets.expired) return "ticket_expired_code";
  if (ticket === invitationTickets.used) return "invitation_already_accepted";
  if (ticket !== invitationTickets.valid) return "ticket_invalid_code";
  return registered ? "invitation_already_accepted" : undefined;
}

function signUpSteps(host: SignUpHost) {
  return (complete: boolean, strategy: "email_code" | "ticket" = "email_code"): Reply => {
    const attempt = {
      object: "sign_up_attempt",
      id: "sua_fixture",
      status: complete ? "complete" : "missing_requirements",
      unverified_fields: complete ? [] : ["email_address"],
      verifications: {
        email_address: { ...host.verification(complete ? "verified" : "unverified"), strategy },
      },
      email_address: newCustomer,
      created_session_id: complete ? "sess_fixture" : null,
      created_user_id: complete ? "user_fixture" : null,
    };
    return { status: 200, json: { response: attempt, client: { ...host.client(), sign_up: attempt } } };
  };
}

/** Clerk's sign-up attempts on a restricted instance, as Frontend API routes keyed by method and path. */
export function signUpRoutes(host: SignUpHost) {
  let registered = false;
  const step = signUpSteps(host);
  const complete = (strategy: "email_code" | "ticket") => {
    registered = true;
    host.signIn();
    return step(true, strategy);
  };
  const signUps = "POST /v1/client/sign_ups";
  return {
    [signUps]: ({ form }: { form: URLSearchParams }) => {
      if (form.get("strategy") === "ticket") {
        const refusal = invitationError(form.get("ticket"), registered);
        return refusal === undefined ? complete("ticket") : host.refuse(400, refusal);
      }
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
      return complete("email_code");
    },
  };
}
