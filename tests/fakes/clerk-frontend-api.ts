import { parseWebEnv } from "@acme/config";
import { frontendClerkToken } from "./clerk.ts";
import { acceptSecondFactor, staffSecondFactors, staffTester } from "./clerk-second-factor.ts";

const key = parseWebEnv({ APP_PROFILE: "local" }).clerkPublishableKey;
/** The Frontend API host encoded in the offline publishable key that local and CI browser builds use. */
export const clerkFrontendApiOrigin = `https://${atob(key.slice("pk_test_".length)).slice(0, -1)}`;
export const approvedTester = "tester@lectern.test";
export const fixtureCodes = { valid: "424242", expired: "111111" } as const;
/** An approved address whose code delivery fails at the provider. */
export const unreachableTester = "unreachable@lectern.test";

type FixtureRequest = { method: string; pathname: string; form: URLSearchParams };
type FixtureResponse = { status: number; json: unknown; location?: string };

const created = 1_798_000_000_000;
const never = 4_102_444_800_000;

function providerError(status: number, code: string): FixtureResponse {
  return {
    status,
    json: { errors: [{ code, message: code, long_message: code, meta: {} }], clerk_trace_id: "fixture" },
  };
}

function environment() {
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

/** `staff` is an approved Google account with a second factor enrolled. */
type GoogleOutcome = "approved" | "staff" | "unapproved" | "cancelled" | "failed" | "unavailable";
type FixtureState = {
  workspaceOrigin: string;
  signedIn: boolean;
  googleCallback?: string;
  google: GoogleOutcome;
  removed?: boolean;
  staff?: boolean;
};

const verification = (status: string) => ({
  object: "verification",
  status,
  strategy: "email_code",
  attempts: 0,
  expire_at: never,
  error: null,
});

const signInJson = (status: string, identifier = approvedTester) => ({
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
  id: "user_fixture",
  primary_email_address_id: "idn_fixture",
  email_addresses: [emailAddress],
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

const tokenJson = (state: FixtureState) => ({ object: "token", jwt: frontendClerkToken(state.workspaceOrigin) });

const sessionJson = (state: FixtureState) => ({
  object: "session",
  id: "sess_fixture",
  status: "active",
  expire_at: never,
  abandon_at: never,
  last_active_at: created,
  last_active_organization_id: null,
  actor: null,
  factor_verification_age: [0, state.staff ? 0 : -1],
  last_active_token: tokenJson(state),
  public_user_data: {
    first_name: null,
    last_name: null,
    image_url: "",
    has_image: false,
    identifier: approvedTester,
  },
  user: userJson,
  created_at: created,
  updated_at: created,
});

const clientJson = (state: FixtureState, current: unknown) => ({
  object: "client",
  id: "client_fixture",
  sessions: state.signedIn ? [sessionJson(state)] : [],
  sign_in: current,
  sign_up: null,
  last_active_session_id: state.signedIn ? "sess_fixture" : null,
  cookie_expires_at: null,
  created_at: created,
  updated_at: created,
});

function envelope(state: FixtureState, response: unknown, current: unknown = null): FixtureResponse {
  return { status: 200, json: { response, client: clientJson(state, current) } };
}

function signInStep(state: FixtureState, status: string) {
  const attempt = signInJson(status, state.staff ? staffTester : approvedTester);
  return envelope(state, attempt, attempt);
}

function googleStep(state: FixtureState, status: string, verificationStatus: string, code?: string) {
  const attempt = {
    ...signInJson(status),
    first_factor_verification: {
      ...verification(verificationStatus),
      strategy: "oauth_google",
      error: code === undefined ? null : { code, message: code, long_message: code, meta: {} },
      external_verification_redirect_url: `${clerkFrontendApiOrigin}/fixture/google`,
    },
  };
  return envelope(state, attempt, attempt);
}

function googleResult(state: FixtureState): FixtureResponse {
  if (state.removed) return googleStep(state, "needs_first_factor", "failed", "user_banned");
  switch (state.google) {
    case "approved":
      return googleStep(state, "complete", "verified");
    case "staff":
      return googleStep(state, "needs_second_factor", "verified");
    case "unapproved":
      return googleStep(state, "needs_first_factor", "transferable", "external_account_not_found");
    case "cancelled":
      return googleStep(state, "needs_first_factor", "failed", "oauth_access_denied");
    case "failed":
      return googleStep(state, "needs_first_factor", "failed", "oauth_callback_failed");
    case "unavailable":
      return providerError(503, "internal_clerk_error");
  }
}

function returnFromGoogle(state: FixtureState): FixtureResponse {
  if (!state.googleCallback) return providerError(404, "resource_not_found");
  state.signedIn = !state.removed && state.google === "approved";
  const callback = new URL(state.googleCallback);
  callback.searchParams.set("redirect_url", "https://evil.example/app");
  callback.searchParams.set("returnTo", "/app/library");
  return { status: 302, json: null, location: callback.href };
}

function startSignIn(state: FixtureState, form: URLSearchParams) {
  if (form.get("strategy") === "oauth_google") {
    const callback = form.get("redirect_url");
    if (callback !== `${state.workspaceOrigin}/sign-in/google`) return providerError(422, "invalid_redirect_url");
    state.googleCallback = callback;
    state.staff = state.google === "staff";
    return googleStep(state, "needs_first_factor", "unverified");
  }
  const email = form.get("identifier") ?? "";
  if (email === unreachableTester) return providerError(503, "internal_clerk_error");
  if (state.removed) return providerError(403, "user_banned");
  state.staff = email === staffTester;
  if ((email !== approvedTester && !state.staff) || form.get("strategy") !== "email_code") {
    return providerError(422, "form_identifier_not_found");
  }
  return signInStep(state, "needs_first_factor");
}

function attemptCode(state: FixtureState, form: URLSearchParams) {
  const code = form.get("code");
  if (code === fixtureCodes.expired) return providerError(422, "verification_expired");
  if (code !== fixtureCodes.valid) return providerError(422, "form_code_incorrect");
  if (state.staff) return signInStep(state, "needs_second_factor");
  state.signedIn = true;
  return signInStep(state, "complete");
}

function attemptSecondFactor(state: FixtureState, form: URLSearchParams) {
  if (!state.staff) return providerError(422, "strategy_for_user_invalid");
  if (!acceptSecondFactor(form, state)) return providerError(422, "form_code_incorrect");
  state.signedIn = true;
  return signInStep(state, "complete");
}

function fixtureRoutes(state: FixtureState): Record<string, (request: FixtureRequest) => FixtureResponse> {
  const signIns = "POST /v1/client/sign_ins";
  return {
    "POST /v1/dev_browser": () => ({ status: 200, json: { id: "dvb_fixture" } }),
    "GET /v1/environment": () => ({ status: 200, json: environment() }),
    "GET /v1/client": () => ({
      status: 200,
      json: { response: restoredClient(state), client: null },
    }),
    [signIns]: ({ form }) => startSignIn(state, form),
    "GET /fixture/google": () => returnFromGoogle(state),
    "GET /v1/client/sign_ins/sia_fixture": () => googleResult(state),
    [`${signIns}/sia_fixture/prepare_first_factor`]: () => signInStep(state, "needs_first_factor"),
    [`${signIns}/sia_fixture/attempt_first_factor`]: ({ form }) => attemptCode(state, form),
    [`${signIns}/sia_fixture/attempt_second_factor`]: ({ form }) => attemptSecondFactor(state, form),
    "POST /v1/client/sessions/sess_fixture/touch": () => envelope(state, sessionJson(state)),
    "POST /v1/client/sessions/sess_fixture/tokens": () => ({ status: 200, json: tokenJson(state) }),
  };
}

function restoredClient(state: FixtureState) {
  if (state.googleCallback) return clientJson(state, signInJson("needs_first_factor"));
  return state.signedIn ? clientJson(state, null) : null;
}

/** A deterministic Clerk Frontend API for one approved tester. It never creates a sign-up. */
export function createClerkFrontendApi(workspaceOrigin: string) {
  const calls: string[] = [];
  const state: FixtureState = { workspaceOrigin, signedIn: false, google: "approved" };
  const routes = fixtureRoutes(state);
  return {
    calls,
    useGoogleOutcome(outcome: GoogleOutcome) {
      state.google = outcome;
    },
    removeTester() {
      state.removed = true;
    },
    handle(request: FixtureRequest): FixtureResponse {
      const route = `${request.method} ${request.pathname}`;
      calls.push(route);
      return routes[route]?.(request) ?? providerError(404, "resource_not_found");
    },
    /** Answers a browser client's `fetch`, for tests that run the provider's SDK without a browser to route. */
    async respond(request: Request): Promise<Response> {
      const form = new URLSearchParams(request.method === "GET" ? "" : await request.text());
      const answer = this.handle({ method: request.method, pathname: new URL(request.url).pathname, form });
      if (answer.location)
        return new Response(null, { status: answer.status, headers: { location: answer.location } });
      return Response.json(answer.json, { status: answer.status });
    },
  };
}
