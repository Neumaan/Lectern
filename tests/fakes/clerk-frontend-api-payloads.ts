import { parseWebEnv } from "@acme/config";
import { frontendClerkToken } from "./clerk.ts";
import { staffSecondFactors, staffTester } from "./clerk-second-factor.ts";
import * as registration from "./clerk-sign-up.ts";
import { staffReverificationProof, staffReverificationSessionId } from "./clerk-staff-reverify.ts";

const { approvedTester, newCustomer, newCustomerSession } = registration;
const key = parseWebEnv({ APP_PROFILE: "local" }).clerkPublishableKey;
/** The Frontend API host encoded in the offline publishable key that local and CI browser builds use. */
export const clerkFrontendApiOrigin = `https://${atob(key.slice("pk_test_".length)).slice(0, -1)}`;

export type FixtureRequest = { method: string; pathname: string; form: URLSearchParams };
export type FixtureResponse = { status: number; json: unknown; location?: string };

export type GoogleOutcome =
  | "approved"
  | "staff"
  | "new"
  | "unapproved"
  | "sign-up-unavailable"
  | "cancelled"
  | "failed"
  | "unavailable";

export type FixtureState = {
  workspaceOrigin: string;
  signedIn: boolean;
  email: string;
  users: ReturnType<typeof registration.clerkUsers>;
  googleCallback?: string;
  transferableEmail?: string | undefined;
  google: GoogleOutcome;
  removed?: boolean;
  staff?: boolean;
  reverification?: "pending" | "complete";
};

const created = 1_798_000_000_000;
const never = 4_102_444_800_000;

export function providerError(status: number, code: string): FixtureResponse {
  return {
    status,
    json: { errors: [{ code, message: code, long_message: code, meta: {} }], clerk_trace_id: "fixture" },
  };
}

export const verification = (status: string, strategy: "email_code" | "ticket" | "totp" = "email_code") => ({
  object: "verification",
  status,
  strategy,
  attempts: 0,
  expire_at: never,
  error: null,
});

const sessionName = (state: FixtureState) => (state.email === newCustomer ? newCustomerSession.name : "fixture");
export const sessionId = (state: FixtureState) =>
  state.reverification === undefined ? `sess_${sessionName(state)}` : staffReverificationSessionId;
const subject = (state: FixtureState) =>
  state.reverification === undefined ? state.users.find(state.email) : "user_staff";

export const signInJson = (status: string, identifier = approvedTester) => ({
  object: "sign_in_attempt",
  id: "sia_fixture",
  status,
  identifier,
  supported_identifiers: ["email_address"],
  supported_first_factors: [
    { strategy: "email_code", safe_identifier: identifier, email_address_id: "idn_fixture" },
  ],
  supported_second_factors: status === "needs_second_factor" ? staffSecondFactors : null,
  first_factor_verification: verification(status === "needs_first_factor" ? "unverified" : "verified"),
  second_factor_verification: null,
  created_session_id: status === "complete" ? "sess_fixture" : null,
  user_data: { first_name: null, last_name: null, image_url: "", has_image: false },
});

const emailAddress = {
  object: "email_address",
  id: "idn_fixture",
  email_address: approvedTester,
  verification: verification("verified"),
  linked_to: [],
};

const userJson = {
  object: "user",
  primary_email_address_id: "idn_fixture",
  phone_numbers: [],
  web3_wallets: [],
  external_accounts: [],
  enterprise_accounts: [],
  passkeys: [],
  organization_memberships: [],
  image_url: "",
  has_image: false,
  public_metadata: {},
  unsafe_metadata: {},
  created_at: created,
  updated_at: created,
};

export const tokenJson = (state: FixtureState) => ({
  object: "token",
  jwt:
    state.reverification === undefined
      ? frontendClerkToken(state.workspaceOrigin, sessionName(state), subject(state))
      : staffReverificationProof(state.workspaceOrigin, state.reverification === "complete"),
});

export const sessionJson = (state: FixtureState) => ({
  object: "session",
  id: sessionId(state),
  status: "active",
  expire_at: never,
  abandon_at: never,
  last_active_at: created,
  last_active_organization_id: null,
  actor: null,
  factor_verification_age: [0, state.reverification === "pending" ? 60 : state.staff ? 0 : -1],
  last_active_token: tokenJson(state),
  public_user_data: {
    first_name: null,
    last_name: null,
    image_url: "",
    has_image: false,
    identifier: state.email,
  },
  user: { ...userJson, id: subject(state), email_addresses: [{ ...emailAddress, email_address: state.email }] },
  created_at: created,
  updated_at: created,
});

export const clientJson = (state: FixtureState, current: unknown) => ({
  object: "client",
  id: "client_fixture",
  sessions: state.signedIn ? [sessionJson(state)] : [],
  sign_in: current,
  sign_up: null,
  last_active_session_id: state.signedIn ? sessionId(state) : null,
  cookie_expires_at: null,
  created_at: created,
  updated_at: created,
});

export function envelope(state: FixtureState, response: unknown, current: unknown = null): FixtureResponse {
  return { status: 200, json: { response, client: clientJson(state, current) } };
}

export function signInStep(state: FixtureState, status: string) {
  const attempt = {
    ...signInJson(status, state.staff ? staffTester : state.email),
    created_session_id: status === "complete" ? sessionId(state) : null,
  };
  return envelope(state, attempt, attempt);
}

export function googleStep(state: FixtureState, status: string, verificationStatus: string, code?: string) {
  const attempt = {
    ...signInJson(status, state.staff ? staffTester : state.email),
    created_session_id: status === "complete" ? sessionId(state) : null,
    first_factor_verification: {
      ...verification(verificationStatus),
      strategy: "oauth_google",
      error: code === undefined ? null : { code, message: code, long_message: code, meta: {} },
      external_verification_redirect_url: `${clerkFrontendApiOrigin}/fixture/google`,
    },
  };
  return envelope(state, attempt, attempt);
}
