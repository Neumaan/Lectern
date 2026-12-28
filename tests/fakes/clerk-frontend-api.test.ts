import { expect, test } from "vitest";
import { frontendClerkToken } from "./clerk.ts";
import {
  approvedTester,
  clerkFrontendApiOrigin,
  createClerkFrontendApi,
  fixtureCodes,
  unreachableTester,
} from "./clerk-frontend-api.ts";
import { secondFactorCodes, staffTester } from "./clerk-second-factor.ts";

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

test("answers an SDK fetch with the routed reply, reading the form body only from a POST", async () => {
  const api = createClerkFrontendApi(workspace);
  const started = await api.respond(
    new Request(`${clerkFrontendApiOrigin}/v1/client/sign_ins?__clerk_api_version=fixture`, {
      method: "POST",
      body: new URLSearchParams({ identifier: approvedTester, strategy: "email_code" }),
    }),
  );
  expect(started.status).toBe(200);
  expect(await started.json()).toMatchObject({ response: { id: "sia_fixture", identifier: approvedTester } });
  const google = await api.respond(new Request(`${clerkFrontendApiOrigin}/fixture/google`));
  expect([google.status, google.headers.get("location")]).toEqual([404, null]);
  expect(await google.json()).toMatchObject({ errors: [{ code: "resource_not_found" }] });
  expect(api.calls).toEqual(["POST /v1/client/sign_ins", "GET /fixture/google"]);
});

test("answers the return from Google with the redirect to the workspace callback", async () => {
  const api = createClerkFrontendApi(workspace);
  api.handle(
    post("/v1/client/sign_ins", { strategy: "oauth_google", redirect_url: `${workspace}/sign-in/google` }),
  );
  const returned = await api.respond(new Request(`${clerkFrontendApiOrigin}/fixture/google`));
  expect(returned.status).toBe(302);
  expect(new URL(returned.headers.get("location") ?? "").pathname).toBe("/sign-in/google");
  expect(await returned.text()).toBe("");
});

test("a staff sign-in waits for one authenticator or unspent backup code before it completes", () => {
  const api = createClerkFrontendApi(workspace);
  const signIn = (step: string, form: Record<string, string>) =>
    api.handle(post(`/v1/client/sign_ins${step}`, form));
  const second = (strategy: string, code: string) =>
    signIn("/sia_fixture/attempt_second_factor", { strategy, code });
  const incorrect = { status: 422, json: { errors: [{ code: "form_code_incorrect" }] } };
  expect(second("totp", secondFactorCodes.authenticator)).toMatchObject({
    json: { errors: [{ code: "strategy_for_user_invalid" }] },
  });
  signIn("", { identifier: staffTester, strategy: "email_code" });
  expect(signIn("/sia_fixture/attempt_first_factor", { code: fixtureCodes.valid })).toMatchObject({
    json: {
      response: {
        status: "needs_second_factor",
        identifier: staffTester,
        supported_second_factors: [{ strategy: "totp" }, { strategy: "backup_code" }],
      },
      client: { sessions: [] },
    },
  });
  expect(second("totp", "000000")).toMatchObject(incorrect);
  expect(second("backup_code", secondFactorCodes.backup)).toMatchObject({
    json: { response: { status: "complete" } },
  });
  expect(second("backup_code", secondFactorCodes.backup)).toMatchObject(incorrect);
  expect(second("totp", secondFactorCodes.authenticator)).toMatchObject({
    json: { response: { status: "complete" }, client: { last_active_session_id: "sess_fixture" } },
  });
});
