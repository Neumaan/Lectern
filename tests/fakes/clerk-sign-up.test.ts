import { expect, test } from "vitest";
import { frontendClerkToken } from "./clerk.ts";
import { approvedTester, createClerkFrontendApi, fixtureCodes, unreachableTester } from "./clerk-frontend-api.ts";
import { invitationTickets, newCustomer } from "./clerk-sign-up.ts";

const post = (pathname: string, form: Record<string, string>) => ({
  method: "POST",
  pathname,
  form: new URLSearchParams(form),
});
const refusal = (status: number, code: string) => ({ status, json: { errors: [{ code }] } });

test("registers only the new customer, once, and refuses every other address", () => {
  const api = createClerkFrontendApi("http://workspace.localhost:5173");
  const signUp = (email_address: string) => api.handle(post("/v1/client/sign_ups", { email_address }));
  expect(signUp("someone@lectern.test")).toMatchObject(refusal(403, "sign_up_mode_restricted"));
  expect(signUp(approvedTester)).toMatchObject(refusal(422, "form_identifier_exists"));
  expect(signUp(unreachableTester)).toMatchObject({ status: 503 });
  expect(signUp(newCustomer)).toMatchObject({ json: { response: { status: "missing_requirements" } } });
  const attempt = (code: string) =>
    api.handle(post("/v1/client/sign_ups/sua_fixture/attempt_verification", { code }));
  expect(attempt("000000")).toMatchObject(refusal(422, "form_code_incorrect"));
  expect(attempt(fixtureCodes.valid)).toMatchObject({
    json: { response: { status: "complete" }, client: { last_active_session_id: "sess_new" } },
  });
  expect(signUp(newCustomer)).toMatchObject(refusal(400, "session_exists"));
  api.handle(post("/v1/client/sessions", {}));
  expect(signUp(newCustomer)).toMatchObject(refusal(422, "form_identifier_exists"));
});

const get = (pathname: string) => ({ method: "GET", pathname, form: new URLSearchParams() });
const workspace = "http://workspace.localhost:5173";

test("verifies a fresh invitation's email once and refuses used or expired invitation tickets", () => {
  const api = createClerkFrontendApi(workspace);
  const redeem = (ticket: string) => api.handle(post("/v1/client/sign_ups", { strategy: "ticket", ticket }));
  expect(redeem(invitationTickets.expired)).toMatchObject(refusal(400, "ticket_expired_code"));
  expect(redeem(invitationTickets.used)).toMatchObject(refusal(400, "invitation_already_accepted"));
  expect(api.handle(get("/v1/client"))).toMatchObject({ json: { response: null } });
  expect(redeem(invitationTickets.valid)).toMatchObject({
    json: {
      response: {
        status: "complete",
        email_address: newCustomer,
        verifications: { email_address: { status: "verified", strategy: "ticket" } },
      },
      client: { last_active_session_id: "sess_new" },
    },
  });
  api.handle(post("/v1/client/sessions", {}));
  expect(redeem(invitationTickets.valid)).toMatchObject(refusal(400, "invitation_already_accepted"));
});

test("an email sign-up and a later Google sign-in with the same address open one Clerk user", () => {
  const api = createClerkFrontendApi(workspace);
  const token = () => api.handle(post("/v1/client/sessions/sess_new/tokens", {})).json;
  api.handle(post("/v1/client/sign_ups", { email_address: newCustomer }));
  api.handle(post("/v1/client/sign_ups/sua_fixture/attempt_verification", { code: fixtureCodes.valid }));
  const emailToken = token();
  expect(emailToken).toEqual({ object: "token", jwt: frontendClerkToken(workspace, "new", "user_new") });
  api.useGoogleOutcome("new");
  api.handle(
    post("/v1/client/sign_ins", { strategy: "oauth_google", redirect_url: `${workspace}/sign-in/google` }),
  );
  api.handle(get("/fixture/google"));
  expect(api.handle(get("/v1/client/sign_ins/sia_fixture"))).toMatchObject({
    json: { response: { status: "complete", first_factor_verification: { status: "verified" } } },
  });
  expect(token()).toEqual(emailToken);
  expect(api.users.list()).toEqual([
    [approvedTester, "user_fixture"],
    [newCustomer, "user_new"],
  ]);
});
