// @vitest-environment jsdom
import {
  APP_ROUTES,
  defaultFeatures,
  defaultLocalization,
  defaultPublicContent,
  GOOGLE_SIGN_IN_CALLBACK_PATH,
  SIGN_IN_SESSION_PATH,
} from "@acme/config";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { frontendClerkToken } from "../../../tests/fakes/clerk.ts";
import * as fake from "../../../tests/fakes/clerk-frontend-api.ts";
import { secondFactorCodes } from "../../../tests/fakes/clerk-second-factor.ts";
import { createFetchHarness } from "../../../tests/fakes/fetch-harness.ts";
import { clearLeftoverTimers } from "../../../tests/fakes/leftover-timers.ts";
import "./sign-in-form.tsx";

const fetchHarness = createFetchHarness();
clearLeftoverTimers();
/** The callback page waits for the page module's cold import and the provider client's load on a busy machine. */
const settleMs = 5_000;
const copy = defaultPublicContent.signIn;
/** The values the build defines for the sign-in page. */
const buildDefines = {
  __PUBLIC_SITE_ORIGIN__: "http://127.0.0.1:4321",
  __API_ORIGIN__: "http://127.0.0.1:3000",
  __CLERK_PUBLISHABLE_KEY__: `pk_test_${btoa("clerk.lectern.test$")}`,
  __SIGN_IN_HANDOFF_DEADLINE_MS__: 2000,
  __SIGN_IN_CLERK_DEADLINE_MS__: 4000,
  __SHELL_DEADLINE_MS__: 10_000,
  __THEME_COOKIE_MAX_AGE_SECONDS__: 600,
};

beforeEach(() => {
  for (const [name, value] of Object.entries(buildDefines)) vi.stubGlobal(name, value);
  fetchHarness.install();
  document.body.innerHTML = '<div id="root"></div>';
  // Google sends the browser back to the callback page.
  window.history.replaceState(null, "", GOOGLE_SIGN_IN_CALLBACK_PATH);
});

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
  vi.resetModules();
  fetchHarness.reset();
  fetchHarness.restore();
});

/** The published shell: the default content, features and localization. */
function shell(path: string) {
  const published: Record<string, unknown> = {
    "/rpc/workspace/content": defaultPublicContent,
    "/rpc/workspace/features": defaultFeatures,
    "/rpc/workspace/localization": defaultLocalization,
    "/rpc/workspace/theme": {},
    "/private/rpc/account/preferences/get": { theme: "system" },
    "/rpc/workspace/bootstrap": { appName: "Lectern", artifactTypes: [] },
  };
  const payload = published[path];
  if (payload === undefined) return new Response("unexpected request", { status: 500 });
  return Response.json({ json: payload });
}

type GoogleOutcome = Parameters<ReturnType<typeof fake.createClerkFrontendApi>["useGoogleOutcome"]>[0];

/** Serves the Clerk fake after a Google sign-in with `outcome`, and records each workspace session hand-off. */
function returnFromGoogle(outcome: GoogleOutcome, handoffStatus = 204) {
  const api = fake.createClerkFrontendApi(window.location.origin);
  api.useGoogleOutcome(outcome);
  const start = { strategy: "oauth_google", redirect_url: window.location.href };
  api.handle({ method: "POST", pathname: "/v1/client/sign_ins", form: new URLSearchParams(start) });
  api.handle({ method: "GET", pathname: "/fixture/google", form: new URLSearchParams() });
  const handoffs: string[] = [];
  fetchHarness.respondWith((input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.origin === fake.clerkFrontendApiOrigin) return api.respond(request);
    if (url.pathname !== SIGN_IN_SESSION_PATH) return shell(url.pathname);
    handoffs.push(request.headers.get("authorization") ?? "none");
    return new Response(null, { status: handoffStatus });
  });
  return { handoffs, api };
}

/** The page went back to sign-in and names the problem beside the Google button. */
async function expectGoogleProblem(title: string, body: string) {
  expect(await screen.findByText(title, undefined, { timeout: settleMs })).not.toBeNull();
  expect(screen.getByText(body)).not.toBeNull();
  expect(window.location.pathname).toBe(APP_ROUTES.signIn);
  const google = screen.getByRole("button", { name: copy.googleLabel });
  expect(google.getAttribute("aria-describedby")).toBe("sign-in-problem");
  expect(screen.getByLabelText(copy.emailLabel)).not.toBeNull();
}

test("hands an approved Google sign-in to the workspace session", async () => {
  const { handoffs } = returnFromGoogle("approved");
  await import("./sign-in.tsx");
  expect((await screen.findByRole("status", undefined, { timeout: settleMs })).textContent).toBe(
    copy.completingGoogle,
  );
  const sessionToken = frontendClerkToken(window.location.origin);
  await waitFor(() => expect(handoffs).toEqual([`Bearer ${sessionToken}`]), { timeout: settleMs });
  expect(screen.queryByLabelText(copy.emailLabel)).toBeNull();
}, 30_000);

test("returns to sign-in when the workspace refuses an approved Google sign-in", async () => {
  const { handoffs } = returnFromGoogle("approved", 503);
  await import("./sign-in.tsx");
  await expectGoogleProblem(copy.unavailableTitle, copy.unavailableBody);
  expect(handoffs).toHaveLength(1);
}, 30_000);

test.for([
  ["yes", "/sign-in#billing"],
  ["https://evil.example/", "/sign-in"],
] as const)(
  "a Google sign-in that starts over with the marker %s stays on %s",
  { timeout: 30_000 },
  async ([marker, destination]) => {
    window.sessionStorage.setItem("sign-in.google.return-to-billing", marker);
    returnFromGoogle("approved", 503);
    await import("./sign-in.tsx");
    await expectGoogleProblem(copy.unavailableTitle, copy.unavailableBody);
    expect(window.location.href).toBe(new URL(destination, window.location.origin).href);
    expect(window.sessionStorage.getItem("sign-in.google.return-to-billing")).toBeNull();
  },
);

const existingUsers = [[fake.approvedTester, "user_fixture"]];

test("signs a new Google account up on the same return path and hands its session to the workspace", async () => {
  const { handoffs, api } = returnFromGoogle("new");
  await import("./sign-in.tsx");
  const { name, subject } = fake.newCustomerSession;
  const sessionToken = frontendClerkToken(window.location.origin, name, subject);
  await waitFor(() => expect(handoffs).toEqual([`Bearer ${sessionToken}`]), { timeout: settleMs });
  expect(api.users.list()).toEqual([...existingUsers, [fake.newCustomer, "user_new"]]);
}, 30_000);

test.for([
  ["unapproved", copy.refusedTitle, copy.refusedBody],
  ["cancelled", copy.cancelledTitle, copy.cancelledBody],
  ["failed", copy.unavailableTitle, copy.unavailableBody],
  ["sign-up-unavailable", copy.unavailableTitle, copy.unavailableBody],
] as const)(
  "a %s Google return lands on /sign-in without a session or a new user",
  { timeout: 30_000 },
  async ([outcome, title, body]) => {
    const { handoffs, api } = returnFromGoogle(outcome);
    window.history.replaceState(null, "", `${GOOGLE_SIGN_IN_CALLBACK_PATH}?redirect_url=https://evil.example/app`);
    await import("./sign-in.tsx");
    await expectGoogleProblem(title, body);
    expect(window.location.href).toBe(`${window.location.origin}${APP_ROUTES.signIn}`);
    expect(handoffs).toEqual([]);
    expect(api.users.list()).toEqual(existingUsers);
  },
);

test("asks a staff member for the authenticator code before handing over the Google sign-in", async () => {
  const { handoffs } = returnFromGoogle("staff");
  await import("./sign-in.tsx");
  const field = await screen.findByLabelText(copy.authenticatorCodeLabel, undefined, { timeout: settleMs });
  expect([window.location.pathname, handoffs]).toEqual([APP_ROUTES.signIn, []]);
  fireEvent.change(field, { target: { value: secondFactorCodes.authenticator } });
  fireEvent.click(screen.getByRole("button", { name: copy.verifyLabel }));
  const sessionToken = frontendClerkToken(window.location.origin);
  await waitFor(() => expect(handoffs).toEqual([`Bearer ${sessionToken}`]), { timeout: settleMs });
}, 30_000);
