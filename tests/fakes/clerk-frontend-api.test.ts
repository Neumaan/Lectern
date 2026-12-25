import { expect, test } from "vitest";
import { frontendClerkToken } from "./clerk.ts";
import {
  approvedTester,
  clerkFrontendApiOrigin,
  createClerkFrontendApi,
  fixtureCodes,
  unreachableTester,
} from "./clerk-frontend-api.ts";

const workspace = "http://workspace.localhost:5173";
const post = (pathname: string, form: Record<string, string> = {}) => ({
  method: "POST",
  pathname,
  form: new URLSearchParams(form),
});

test("the fixture serves the Frontend API named by the offline publishable key", () => {
  expect(clerkFrontendApiOrigin).toBe("https://clerk.lectern.test");
});

test("only the approved tester receives a code and no sign-up is ever created", () => {
  const api = createClerkFrontendApi(workspace);
  const start = (identifier: string) =>
    api.handle(post("/v1/client/sign_ins", { identifier, strategy: "email_code" }));
  expect(start("someone@lectern.test")).toMatchObject({
    status: 422,
    json: { errors: [{ code: "form_identifier_not_found" }] },
  });
  expect(start(unreachableTester)).toMatchObject({ status: 503 });
  expect(start(approvedTester)).toMatchObject({
    status: 200,
    json: { response: { id: "sia_fixture", status: "needs_first_factor", identifier: approvedTester } },
  });
  expect(api.handle(post("/v1/client/sign_ups"))).toMatchObject({ status: 404 });
});

test("codes are rejected, expire or complete the sign-in with the workspace session", () => {
  const api = createClerkFrontendApi(workspace);
  const attempt = (code: string) =>
    api.handle(post("/v1/client/sign_ins/sia_fixture/attempt_first_factor", { code, strategy: "email_code" }));
  expect(attempt("000000")).toMatchObject({ status: 422, json: { errors: [{ code: "form_code_incorrect" }] } });
  expect(attempt(fixtureCodes.expired)).toMatchObject({ json: { errors: [{ code: "verification_expired" }] } });
  expect(attempt(fixtureCodes.valid)).toMatchObject({
    status: 200,
    json: {
      response: { status: "complete", created_session_id: "sess_fixture" },
      client: { last_active_session_id: "sess_fixture" },
    },
  });
  expect(api.handle(post("/v1/client/sessions/sess_fixture/tokens"))).toEqual({
    status: 200,
    json: { object: "token", jwt: frontendClerkToken(workspace) },
  });
  expect(api.calls).toEqual([
    "POST /v1/client/sign_ins/sia_fixture/attempt_first_factor",
    "POST /v1/client/sign_ins/sia_fixture/attempt_first_factor",
    "POST /v1/client/sign_ins/sia_fixture/attempt_first_factor",
    "POST /v1/client/sessions/sess_fixture/tokens",
  ]);
});
