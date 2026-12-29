import { acceptSecondFactor, staffTester } from "./clerk-second-factor.ts";
import * as registration from "./clerk-sign-up.ts";
import {
  clerkFrontendApiOrigin,
  clientJson,
  envelope,
  googleStep,
  providerError,
  sessionId,
  sessionJson,
  signInJson,
  signInStep,
  tokenJson,
  verification,
  type FixtureRequest,
  type FixtureResponse,
  type FixtureState,
  type GoogleOutcome,
} from "./clerk-frontend-api-payloads.ts";

export { clerkFrontendApiOrigin };
export { approvedTester, newCustomer, newCustomerSession, unreachableTester } from "./clerk-sign-up.ts";
const { approvedTester, newCustomer, unreachableTester } = registration;
export const fixtureCodes = { valid: "424242", expired: "111111" } as const;

const googleFailureSteps: Partial<Record<GoogleOutcome, readonly [string, string, string?]>> = {
  staff: ["needs_second_factor", "verified"],
  cancelled: ["needs_first_factor", "failed", "oauth_access_denied"],
  failed: ["needs_first_factor", "failed", "oauth_callback_failed"],
};

function googleResult(state: FixtureState): FixtureResponse {
  if (state.removed) return googleStep(state, "needs_first_factor", "failed", "user_banned");
  if (state.google === "unavailable") return providerError(503, "internal_clerk_error");
  const mapped = googleFailureSteps[state.google];
  if (mapped) return googleStep(state, mapped[0], mapped[1], mapped[2]);
  if (state.signedIn) return googleStep(state, "complete", "verified");
  return googleStep(state, "needs_first_factor", "transferable", "external_account_not_found");
}

function returnFromGoogle(state: FixtureState): FixtureResponse {
  if (!state.googleCallback) return providerError(404, "resource_not_found");
  const email = state.removed || state.staff ? undefined : registration.googleAccounts.get(state.google);
  const user = email === undefined ? undefined : state.users.find(email);
  state.transferableEmail = user === undefined ? email : undefined;
  state.signedIn = user !== undefined;
  state.email = email ?? state.email;
  const callback = new URL(state.googleCallback);
  callback.searchParams.set("redirect_url", "https://evil.example/app");
  callback.searchParams.set("returnTo", "/app/library");
  return { status: 302, json: null, location: callback.href };
}

/** Clerk's sign-out from every session of this browser. */
function endSessions(state: FixtureState): FixtureResponse {
  state.signedIn = false;
  return { status: 200, json: { response: clientJson(state, null), client: null } };
}

function startGoogleSignIn(state: FixtureState, callback: string | null) {
  if (callback !== `${state.workspaceOrigin}/sign-in/google`) return providerError(422, "invalid_redirect_url");
  state.googleCallback = callback;
  state.transferableEmail = undefined;
  state.staff = state.google === "staff";
  return googleStep(state, "needs_first_factor", "unverified");
}

function startSignIn(state: FixtureState, form: URLSearchParams) {
  if (state.signedIn) return providerError(400, "session_exists");
  if (form.get("strategy") === "oauth_google") return startGoogleSignIn(state, form.get("redirect_url"));
  const email = form.get("identifier") ?? "";
  if (email === unreachableTester) return providerError(503, "internal_clerk_error");
  if (state.removed) return providerError(403, "user_banned");
  state.staff = email === staffTester;
  if ((state.users.find(email) === undefined && !state.staff) || form.get("strategy") !== "email_code") {
    return providerError(422, "form_identifier_not_found");
  }
  delete state.googleCallback;
  state.email = state.staff ? approvedTester : email;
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
  state.email = approvedTester;
  return signInStep(state, "complete");
}

function restoredClient(state: FixtureState) {
  if (state.googleCallback) return clientJson(state, signInJson("needs_first_factor"));
  return state.signedIn ? clientJson(state, null) : null;
}

function staffReverification(state: FixtureState, status: "needs_second_factor" | "complete") {
  return envelope(state, {
    object: "session_verification",
    id: "sv_fixture",
    level: "second_factor",
    status,
    session: sessionJson(state),
    supported_first_factors: null,
    supported_second_factors: [{ strategy: "totp" }],
    first_factor_verification: null,
    second_factor_verification: verification(status === "complete" ? "verified" : "unverified", "totp"),
  });
}

function attemptReverification(state: FixtureState, form: URLSearchParams) {
  if (form.get("strategy") !== "totp" || !acceptSecondFactor(form, state)) {
    return providerError(422, "form_code_incorrect");
  }
  state.reverification = "complete";
  return staffReverification(state, "complete");
}

function sessionResponse(state: FixtureState, route: string, form: URLSearchParams): FixtureResponse | undefined {
  if (!state.signedIn) return undefined;
  const base = `POST /v1/client/sessions/${sessionId(state)}`;
  if (!route.startsWith(`${base}/`)) return undefined;
  const action = route.slice(base.length);
  if (action === "/touch") return envelope(state, sessionJson(state));
  if (action === "/tokens") return { status: 200, json: tokenJson(state) };
  if (state.reverification === undefined) return undefined;
  if (action === "/verify" && form.get("level") === "second_factor") {
    state.reverification = "pending";
    return staffReverification(state, "needs_second_factor");
  }
  if (action === "/verify/attempt_second_factor" && state.reverification === "pending") {
    return attemptReverification(state, form);
  }
  return providerError(422, "strategy_for_user_invalid");
}

function fixtureRoutes(state: FixtureState): Record<string, (request: FixtureRequest) => FixtureResponse> {
  const signIns = "POST /v1/client/sign_ins";
  return {
    "POST /v1/dev_browser": () => ({ status: 200, json: { id: "dvb_fixture" } }),
    "GET /v1/environment": () => ({ status: 200, json: registration.clerkEnvironment() }),
    "GET /v1/client": () => ({
      status: 200,
      json: { response: restoredClient(state), client: null },
    }),
    // The SDK sends its DELETE as a POST that names the method in the query.
    "POST /v1/client/sessions": () => endSessions(state),
    [signIns]: ({ form }) => startSignIn(state, form),
    "GET /fixture/google": () => returnFromGoogle(state),
    "GET /v1/client/sign_ins/sia_fixture": () => googleResult(state),
    [`${signIns}/sia_fixture/prepare_first_factor`]: () => signInStep(state, "needs_first_factor"),
    [`${signIns}/sia_fixture/attempt_first_factor`]: ({ form }) => attemptCode(state, form),
    [`${signIns}/sia_fixture/attempt_second_factor`]: ({ form }) => attemptSecondFactor(state, form),
    ...registration.signUpRoutes({
      codes: fixtureCodes,
      users: state.users,
      unreachable: unreachableTester,
      refuse: providerError,
      verification,
      client: () => clientJson(state, null),
      transferable: () => state.transferableEmail,
      hasSession: () => state.signedIn,
      signIn() {
        state.signedIn = true;
        state.email = newCustomer;
        state.transferableEmail = undefined;
      },
    }),
  };
}

async function toFixtureResponse(request: Request, handle: (request: FixtureRequest) => FixtureResponse) {
  const form = new URLSearchParams(request.method === "GET" ? "" : await request.text());
  const answer = handle({ method: request.method, pathname: new URL(request.url).pathname, form });
  return answer.location
    ? new Response(null, { status: answer.status, headers: { location: answer.location } })
    : Response.json(answer.json, { status: answer.status });
}

function fixtureHandler(state: FixtureState, calls: string[]) {
  const routes = fixtureRoutes(state);
  return (request: FixtureRequest): FixtureResponse => {
    const route = `${request.method} ${request.pathname}`;
    calls.push(route);
    return (
      sessionResponse(state, route, request.form) ??
      routes[route]?.(request) ??
      providerError(404, "resource_not_found")
    );
  };
}

/** A deterministic Clerk Frontend API for one approved tester, on an instance with restricted sign-up. */
export function createClerkFrontendApi(workspaceOrigin: string) {
  const calls: string[] = [];
  const users = registration.clerkUsers(approvedTester);
  const state: FixtureState = {
    workspaceOrigin,
    signedIn: false,
    email: approvedTester,
    users,
    google: "approved",
  };
  const handle = fixtureHandler(state, calls);
  return {
    calls,
    users,
    resumeStaffReverification() {
      state.signedIn = true;
      state.staff = true;
      state.reverification = "pending";
    },
    useGoogleOutcome(outcome: GoogleOutcome) {
      state.google = outcome;
    },
    removeTester() {
      state.removed = true;
    },
    handle,
    /** Answers a browser client's `fetch`, for tests that run the provider's SDK without a browser to route. */
    respond(request: Request): Promise<Response> {
      return toFixtureResponse(request, handle);
    },
  };
}
