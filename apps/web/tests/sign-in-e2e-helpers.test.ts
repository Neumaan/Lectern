import { expect, test } from "vitest";
import { createClerkFrontendApi } from "../../../tests/fakes/clerk-frontend-api.ts";
import { workspaceOrigin } from "../../../tests/playwright/workspace.ts";
import { expectNoRegistration, type FrontendApi } from "./sign-in-e2e-helpers.ts";

function frontendApiAfter(routes: readonly { method: string; pathname: string }[]): FrontendApi {
  const api = createClerkFrontendApi(workspaceOrigin);
  for (const route of routes) api.handle({ ...route, form: new URLSearchParams() });
  return Object.assign(api, { hold: () => () => undefined });
}

test("accepts a sign-in that never reached the Clerk sign-up endpoints", () => {
  const api = frontendApiAfter([
    { method: "GET", pathname: "/v1/environment" },
    { method: "POST", pathname: "/v1/client/sign_ins" },
  ]);
  expectNoRegistration(api);
  expect(api.calls).toEqual(["GET /v1/environment", "POST /v1/client/sign_ins"]);
});

test("fails when the browser attempted any sign-up call", () => {
  const api = frontendApiAfter([
    { method: "POST", pathname: "/v1/client/sign_ins" },
    { method: "POST", pathname: "/v1/client/sign_ups" },
  ]);
  expect(() => expectNoRegistration(api)).toThrow("POST /v1/client/sign_ups");
});
