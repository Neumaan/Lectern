import { expect, test } from "vitest";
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
    json: { response: { status: "complete" }, client: { last_active_session_id: "sess_fixture" } },
  });
  expect(signUp(newCustomer)).toMatchObject(refusal(422, "form_identifier_exists"));
});

test("verifies a fresh invitation's email once and refuses used or expired invitation tickets", () => {
  const api = createClerkFrontendApi("http://workspace.localhost:5173");
  const redeem = (ticket: string) => api.handle(post("/v1/client/sign_ups", { strategy: "ticket", ticket }));
  expect(redeem(invitationTickets.expired)).toMatchObject(refusal(400, "ticket_expired_code"));
  expect(redeem(invitationTickets.used)).toMatchObject(refusal(400, "invitation_already_accepted"));
  const readClient = () => api.handle({ method: "GET", pathname: "/v1/client", form: new URLSearchParams() });
  expect(readClient()).toMatchObject({ json: { response: null } });
  expect(redeem(invitationTickets.valid)).toMatchObject({
    json: {
      response: {
        status: "complete",
        email_address: newCustomer,
        verifications: { email_address: { status: "verified", strategy: "ticket" } },
      },
      client: { last_active_session_id: "sess_fixture" },
    },
  });
  expect(redeem(invitationTickets.valid)).toMatchObject(refusal(400, "invitation_already_accepted"));
});
