import { expect, test } from "vitest";
import { frontendClerkToken } from "./clerk.ts";
import {
  clerkFrontendApiOrigin,
  clientJson,
  envelope,
  googleStep,
  providerError,
  sessionJson,
  signInJson,
  signInStep,
  tokenJson,
  verification,
  type FixtureState,
} from "./clerk-frontend-api-payloads.ts";
import { staffSecondFactors, staffTester } from "./clerk-second-factor.ts";
import { approvedTester, clerkUsers, newCustomer } from "./clerk-sign-up.ts";
import { staffReverificationProof } from "./clerk-staff-reverify.ts";

const workspaceOrigin = "http://workspace.localhost:5173";
const state = (overrides: Partial<FixtureState> = {}): FixtureState => ({
  workspaceOrigin,
  signedIn: true,
  email: approvedTester,
  users: clerkUsers(approvedTester),
  google: "approved",
  ...overrides,
});

test("errors and verifications use the Clerk Frontend API shapes", () => {
  expect(providerError(422, "form_code_incorrect")).toEqual({
    status: 422,
    json: {
      errors: [
        {
          code: "form_code_incorrect",
          message: "form_code_incorrect",
          long_message: "form_code_incorrect",
          meta: {},
        },
      ],
      clerk_trace_id: "fixture",
    },
  });
  expect(verification("verified", "totp")).toEqual({
    object: "verification",
    status: "verified",
    strategy: "totp",
    attempts: 0,
    expire_at: 4_102_444_800_000,
    error: null,
  });
});

test("a sign-in attempt offers second factors only when it needs one and names its session once complete", () => {
  expect(signInJson("needs_first_factor")).toMatchObject({
    identifier: approvedTester,
    supported_second_factors: null,
    first_factor_verification: { status: "unverified" },
    created_session_id: null,
  });
  expect(signInJson("needs_second_factor", staffTester)).toMatchObject({
    identifier: staffTester,
    supported_second_factors: staffSecondFactors,
    first_factor_verification: { status: "verified" },
  });
  expect(signInJson("complete").created_session_id).toBe("sess_fixture");
});

test("the session reports the signed-in user and the age of each verified factor", () => {
  const customer = sessionJson(state());
  expect(customer).toMatchObject({
    id: "sess_fixture",
    factor_verification_age: [0, -1],
    public_user_data: { identifier: approvedTester },
    user: { id: "user_fixture", email_addresses: [{ id: "idn_fixture", email_address: approvedTester }] },
  });
  expect(customer.last_active_token).toEqual({ object: "token", jwt: frontendClerkToken(workspaceOrigin) });
  expect(sessionJson(state({ staff: true })).factor_verification_age).toEqual([0, 0]);
});

test("a registered new customer gets their own session and subject", () => {
  const users = clerkUsers(approvedTester);
  users.register();
  const session = sessionJson(state({ email: newCustomer, users }));
  expect([session.id, session.user.id]).toEqual(["sess_new", "user_new"]);
  expect(session.last_active_token.jwt).toBe(frontendClerkToken(workspaceOrigin, "new", "user_new"));
});

test("staff reverification swaps in the staff session and its proof until the second factor is fresh", () => {
  const pending = sessionJson(state({ staff: true, reverification: "pending" }));
  expect([pending.id, pending.user.id, pending.factor_verification_age]).toEqual([
    "sess_staffreverify",
    "user_staff",
    [0, 60],
  ]);
  expect(pending.last_active_token.jwt).toBe(staffReverificationProof(workspaceOrigin, false));
  expect(tokenJson(state({ reverification: "complete" }))).toEqual({
    object: "token",
    jwt: staffReverificationProof(workspaceOrigin, true),
  });
});

test("the client lists the session only while signed in and wraps each reply in an envelope", () => {
  expect(clientJson(state({ signedIn: false }), null)).toMatchObject({
    sessions: [],
    sign_in: null,
    last_active_session_id: null,
  });
  const reply = envelope(state(), { object: "token" }, { id: "sia_fixture" });
  expect(reply).toMatchObject({
    status: 200,
    json: {
      response: { object: "token" },
      client: { sign_in: { id: "sia_fixture" }, last_active_session_id: "sess_fixture" },
    },
  });
  expect(reply.json).toMatchObject({ client: { sessions: [{ id: "sess_fixture" }] } });
});

test("a sign-in step reports the attempt as both the response and the client's current sign-in", () => {
  const step = signInStep(state({ staff: true, reverification: "complete" }), "complete");
  expect(step.json).toMatchObject({
    response: { identifier: staffTester, created_session_id: "sess_staffreverify" },
    client: { sign_in: { identifier: staffTester, created_session_id: "sess_staffreverify" } },
  });
  expect(signInStep(state(), "needs_first_factor").json).toMatchObject({
    response: { identifier: approvedTester, created_session_id: null },
  });
});

test("a Google step carries the OAuth verification, its redirect and any provider error", () => {
  expect(googleStep(state(), "needs_identifier", "unverified", "oauth_access_denied").json).toMatchObject({
    response: {
      status: "needs_identifier",
      created_session_id: null,
      first_factor_verification: {
        status: "unverified",
        strategy: "oauth_google",
        error: { code: "oauth_access_denied" },
        external_verification_redirect_url: `${clerkFrontendApiOrigin}/fixture/google`,
      },
    },
  });
  expect(googleStep(state(), "complete", "verified").json).toMatchObject({
    response: { created_session_id: "sess_fixture", first_factor_verification: { error: null } },
  });
});
