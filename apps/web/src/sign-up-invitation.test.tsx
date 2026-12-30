// @vitest-environment jsdom
import {
  APP_ROUTES,
  defaultFeatures,
  defaultLocalization,
  defaultPublicContent,
  GOOGLE_SIGN_IN_CALLBACK_PATH,
  SIGN_IN_SESSION_PATH,
} from "@acme/config";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { frontendClerkToken } from "../../../tests/fakes/clerk.ts";
import {
  clerkFrontendApiOrigin,
  createClerkFrontendApi,
  newCustomerSession,
} from "../../../tests/fakes/clerk-frontend-api.ts";
import { invitationTickets } from "../../../tests/fakes/clerk-sign-up.ts";
import { createFetchHarness } from "../../../tests/fakes/fetch-harness.ts";
import { clearLeftoverTimers } from "../../../tests/fakes/leftover-timers.ts";

const copy = { ...defaultPublicContent.signIn, acceptInvitationLabel: "Accept staging invitation" };
const fetchHarness = createFetchHarness();
clearLeftoverTimers();
const renderTimeout = { timeout: 5_000 };
const inviteButton = { name: copy.acceptInvitationLabel };

afterEach(() => {
  document.body.replaceChildren();
  window.history.replaceState(null, "", "/");
  fetchHarness.reset();
  fetchHarness.restore();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

beforeEach(() => {
  vi.setSystemTime(new Date("2099-12-31T23:00:00Z")); // Keep the fake session's refresh delay in timer range.
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "http://127.0.0.1:4321");
  vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1:3000");
  vi.stubGlobal("__CLERK_PUBLISHABLE_KEY__", "pk_test_" + btoa(new URL(clerkFrontendApiOrigin).host + "$"));
  vi.stubGlobal("__SIGN_IN_HANDOFF_DEADLINE_MS__", 2000);
  vi.stubGlobal("__SIGN_IN_CLERK_DEADLINE_MS__", 4000);
  vi.stubGlobal("__SHELL_DEADLINE_MS__", 10_000);
  vi.stubGlobal("__THEME_COOKIE_MAX_AGE_SECONDS__", 600);
  document.body.innerHTML = '<div id="root"></div>';
  fetchHarness.install();
});

async function openPage(path: string, ticket: string, firstHandoffStatus = 204) {
  const query = new URLSearchParams({
    __clerk_ticket: ticket,
    __clerk_status: "sign_in",
    email: "uninvited@lectern.test",
    redirect_url: "https://evil.example",
    returnTo: "/app/library",
  });
  window.history.replaceState(null, "", path + "?" + query.toString());

  const api = createClerkFrontendApi(window.location.origin);
  const handoffs: { url: string; authorization: string | null }[] = [];
  const attempts: string[] = [];
  const published: Record<string, unknown> = {
    "/rpc/workspace/content": { ...defaultPublicContent, signIn: copy },
    "/rpc/workspace/features": defaultFeatures,
    "/rpc/workspace/localization": defaultLocalization,
    "/rpc/workspace/theme": {},
    "/private/rpc/account/preferences/get": { theme: "system" },
    "/rpc/workspace/bootstrap": { appName: "Lectern", artifactTypes: [] },
  };
  fetchHarness.respondWith(async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.origin === clerkFrontendApiOrigin) {
      if (url.pathname === "/v1/client/sign_ups") attempts.push(await request.clone().text());
      return api.respond(request);
    }
    if (url.pathname === SIGN_IN_SESSION_PATH) {
      handoffs.push({ url: request.url, authorization: request.headers.get("authorization") });
      return new Response(null, { status: handoffs.length === 1 ? firstHandoffStatus : 204 });
    }
    const payload = published[url.pathname];
    return payload === undefined ? new Response(null, { status: 500 }) : Response.json({ json: payload });
  });
  await import("./sign-in.tsx");
  return { api, attempts, handoffs };
}

test("accepts the invitation after the terms notice and hands off one verified session", async () => {
  const { api, attempts, handoffs } = await openPage(APP_ROUTES.signUp, invitationTickets.valid);
  const button = await screen.findByRole("button", inviteButton, renderTimeout);
  expect(screen.getByText(copy.termsNotice).compareDocumentPosition(button)).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING,
  );
  expect(api.calls).toEqual([]);
  fireEvent.click(button);
  await waitFor(
    () =>
      expect(handoffs).toEqual([
        {
          url: window.location.origin + "/sign-in/session",
          authorization: `Bearer ${frontendClerkToken(window.location.origin, newCustomerSession.name, newCustomerSession.subject)}`,
        },
      ]),
    renderTimeout,
  );
  expect(
    attempts.map((form) => {
      const fields = new URLSearchParams(form);
      fields.delete("locale");
      fields.delete("timezone");
      return Object.fromEntries(fields);
    }),
  ).toEqual([{ strategy: "ticket", ticket: invitationTickets.valid }]);
  expect(api.calls.filter((call) => call.includes("sign_ups"))).toEqual(["POST /v1/client/sign_ups"]);
  expect(window.location.pathname + window.location.search).toBe(APP_ROUTES.signUp);
}, 30_000);

test("retries a failed workspace handoff with the already verified invitation session", async () => {
  const { attempts, handoffs } = await openPage(APP_ROUTES.signUp, invitationTickets.valid, 503);
  fireEvent.click(await screen.findByRole("button", inviteButton, renderTimeout));
  expect((await screen.findByRole("alert", undefined, renderTimeout)).textContent).toBe(
    copy.unavailableTitle + copy.unavailableBody,
  );
  fireEvent.click(screen.getByRole("button", inviteButton));
  await waitFor(() => expect(handoffs).toHaveLength(2), renderTimeout);
  expect(handoffs[1]).toEqual(handoffs[0]);
  expect(attempts).toHaveLength(1);
}, 30_000);

test.each([invitationTickets.used, invitationTickets.expired])(
  "refuses %s without handing off a workspace session",
  async (ticket) => {
    const { api, handoffs } = await openPage(APP_ROUTES.signUp, ticket);
    fireEvent.click(await screen.findByRole("button", inviteButton, renderTimeout));
    const refusal = await screen.findByRole("alert", undefined, renderTimeout);
    expect(refusal.textContent).toBe(
      "This invitation can't be acceptedSign in if you already have an account, or ask the owner for a new invitation.",
    );
    expect(screen.getByRole("link", { name: copy.signInLinkLabel }).getAttribute("href")).toBe(APP_ROUTES.signIn);
    expect(handoffs).toEqual([]);
    const client = api.handle({ method: "GET", pathname: "/v1/client", form: new URLSearchParams() });
    expect(client.json).toEqual({ response: null, client: null });
  },
  30_000,
);

test.each([APP_ROUTES.signIn, GOOGLE_SIGN_IN_CALLBACK_PATH])(
  "ignores an invitation on %s",
  async (path) => {
    const { api, handoffs } = await openPage(path, invitationTickets.valid);
    expect(await screen.findByLabelText(copy.emailLabel, undefined, renderTimeout)).not.toBeNull();
    expect(screen.queryByRole("button", inviteButton)).toBeNull();
    expect(api.calls.filter((call) => call.includes("sign_ups"))).toEqual([]);
    expect(handoffs).toEqual([]);
  },
  30_000,
);
