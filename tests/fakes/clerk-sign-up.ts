/** A new address the restricted instance lets register, as an invitation would. It refuses every other one. */
export const newCustomer = "new@lectern.test";
export const newCustomerSession = { name: "new", subject: "user_new" };
export const invitationTickets = {
  valid: "fixture-invitation-valid",
  used: "fixture-invitation-used",
  expired: "fixture-invitation-expired",
} as const;
/** A Google account with no Clerk user, whose address the restricted instance refuses to register. */
const unknownGoogleAccount = "someone@lectern.test";

/**
 * The instance's Clerk users by verified address. One address opens one user, whichever method verified it, as
 * Clerk links a Google account to the user that already holds its verified address.
 */
export function clerkUsers(existing: string) {
  const users = new Map([[existing, "user_fixture"]]);
  return {
    find: (email: string) => users.get(email),
    register() {
      users.set(newCustomer, newCustomerSession.subject);
    },
    list: () => [...users],
  };
}

type Reply = { status: number; json: unknown };
/** What the sign-up routes borrow from the Frontend API fake they extend. */
export type SignUpHost = {
  codes: { valid: string; expired: string };
  users: ReturnType<typeof clerkUsers>;
  unreachable: string;
  refuse(status: number, code: string): Reply;
  verification(status: string, strategy?: "email_code" | "ticket"): unknown;
  client(): object;
  /** The address of the Google account whose sign-in Clerk can transfer to a sign-up, if there is one. */
  transferable(): string | undefined;
  /** Whether this browser already holds a session, which Clerk refuses to sign up over. */
  hasSession(): boolean;
  /** Makes the new customer's session active. */
  signIn(): void;
};

function registrationRefusal(host: SignUpHost, email: string | undefined) {
  if (email === undefined) return host.refuse(422, "form_param_missing");
  if (email === host.unreachable) return host.refuse(503, "internal_clerk_error");
  if (host.users.find(email) !== undefined) return host.refuse(422, "form_identifier_exists");
  return email === newCustomer ? undefined : host.refuse(403, "sign_up_mode_restricted");
}

const signUps = "POST /v1/client/sign_ups";
const signUpAttempt = { object: "sign_up_attempt", id: "sua_fixture", email_address: newCustomer };

function invitationError(host: SignUpHost, ticket: string | null) {
  if (ticket === invitationTickets.expired) return "ticket_expired_code";
  if (ticket === invitationTickets.used) return "invitation_already_accepted";
  if (ticket !== invitationTickets.valid) return "ticket_invalid_code";
  return host.users.find(newCustomer) === undefined ? undefined : "invitation_already_accepted";
}

function buildSignUpStep(
  host: SignUpHost,
  complete: boolean,
  strategy: "email_code" | "ticket" = "email_code",
): Reply {
  const attempt = {
    ...signUpAttempt,
    status: complete ? "complete" : "missing_requirements",
    unverified_fields: complete ? [] : ["email_address"],
    verifications: { email_address: host.verification(complete ? "verified" : "unverified", strategy) },
    created_session_id: complete ? `sess_${newCustomerSession.name}` : null,
    created_user_id: complete ? newCustomerSession.subject : null,
  };
  return { status: 200, json: { response: attempt, client: { ...host.client(), sign_up: attempt } } };
}

/** Clerk's sign-up attempts on a restricted instance, as Frontend API routes keyed by method and path. */
export function signUpRoutes(host: SignUpHost) {
  let pending = false;
  const finish = (strategy?: "ticket") => {
    pending = false;
    host.users.register();
    host.signIn();
    return buildSignUpStep(host, true, strategy);
  };
  return {
    [signUps]: ({ form }: { form: URLSearchParams }) => {
      if (host.hasSession()) return host.refuse(400, "session_exists");
      if (form.get("strategy") === "ticket") {
        const refusal = invitationError(host, form.get("ticket"));
        return refusal === undefined ? finish("ticket") : host.refuse(400, refusal);
      }
      const transfer = form.get("transfer") === "true";
      const refusal = registrationRefusal(
        host,
        transfer ? host.transferable() : (form.get("email_address") ?? ""),
      );
      if (refusal) return refusal;
      pending = !transfer;
      return transfer ? finish() : buildSignUpStep(host, false);
    },
    [`${signUps}/sua_fixture/prepare_verification`]: () => buildSignUpStep(host, false),
    [`${signUps}/sua_fixture/attempt_verification`]: ({ form }: { form: URLSearchParams }) => {
      const code = form.get("code");
      if (code === host.codes.expired) return host.refuse(422, "verification_expired");
      if (code !== host.codes.valid || !pending) return host.refuse(422, "form_code_incorrect");
      return finish();
    },
  };
}

export const approvedTester = "tester@lectern.test";
export const unreachableTester = "unreachable@lectern.test";

export const googleAccounts = new Map<string, string>([
  ["approved", approvedTester],
  ["new", newCustomer],
  ["unapproved", unknownGoogleAccount],
  ["sign-up-unavailable", unreachableTester],
]);

export function clerkEnvironment() {
  return {
    object: "environment",
    id: "env_fixture",
    auth_config: { object: "auth_config", id: "aac_fixture", single_session_mode: true, claimed_at: null },
    display_config: {
      object: "display_config",
      id: "display_config_fixture",
      instance_environment_type: "development",
      application_name: "Lectern",
      preferred_sign_in_strategy: "otp",
      branded: false,
      show_devmode_warning: false,
      captcha_oauth_bypass: [],
    },
    user_settings: {
      attributes: {
        email_address: {
          enabled: true,
          required: true,
          used_for_first_factor: true,
          first_factors: ["email_code"],
          used_for_second_factor: false,
          second_factors: [],
          verifications: ["email_code"],
          verify_at_sign_up: true,
        },
      },
      social: {},
      sign_in: { second_factor: { required: false } },
      sign_up: { captcha_enabled: false, mode: "restricted", progressive: true, legal_consent_enabled: false },
      restrictions: { allowlist: { enabled: true }, blocklist: { enabled: false } },
      actions: { delete_self: false, create_organization: false },
    },
    organization_settings: { enabled: false, max_allowed_memberships: 0, domains: { enabled: false } },
    maintenance_mode: false,
  };
}
