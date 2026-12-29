// @vitest-environment jsdom
import { APP_ROUTES, SIGN_OUT_EVERYWHERE_PATH, defaultPublicContent } from "@acme/config";
import { screen, waitFor } from "@testing-library/dom";
import { fireEvent, render } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectSessionExpiredAlert, setupPageHarness, shellMetaResponse } from "./tests/page-helpers.ts";

const harness = setupPageHarness(async () => (await import("./security-page.tsx")).SecurityPage);

test("renders published copy with one sign-out-all action and shows the published result", async () => {
  const custom = {
    ...defaultPublicContent,
    copy: {
      ...defaultPublicContent.copy,
      securityHeading: "Account security",
      securityIntro: "End every active device session.",
      signOutEverywhereLabel: "End all sessions",
      signOutEverywhereSuccessMessage: "Every device was signed out.",
      signInAgainLabel: "Back to sign in",
    },
  };
  let calls = 0;
  harness.fetchHarness.respondWith((input, init) => {
    const request = new Request(input, init);
    return (
      shellMetaResponse(request.url, custom) ??
      (new URL(request.url).pathname === SIGN_OUT_EVERYWHERE_PATH && request.method === "POST"
        ? ((calls += 1), new Response(null, { status: 204 }))
        : new Response("unexpected", { status: 404 }))
    );
  });
  render(<harness.state.page />);
  const button = await screen.findByRole("button", { name: "End all sessions" });
  expect([
    screen.getByRole("heading", { level: 1 }).textContent,
    screen.queryByRole("list"),
    screen.queryByRole("table"),
  ]).toEqual(["Account security", null, null]);
  fireEvent.click(button);
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Every device was signed out."));
  expect([calls, screen.queryByRole("button", { name: "End all sessions" })]).toEqual([1, null]);
  expect(screen.getByRole("link", { name: "Back to sign in" }).getAttribute("href")).toBe(APP_ROUTES.signIn);
});

test("shows a published error message and keeps the action available when revoking fails", async () => {
  let calls = 0;
  harness.fetchHarness.respondWith((input, init) => {
    const request = new Request(input, init);
    return (
      shellMetaResponse(request.url) ??
      (new URL(request.url).pathname === SIGN_OUT_EVERYWHERE_PATH && request.method === "POST"
        ? ((calls += 1), new Response(null, { status: calls === 1 ? 503 : 204 }))
        : new Response("unexpected", { status: 404 }))
    );
  });
  render(<harness.state.page />);
  const button = await screen.findByRole("button", { name: defaultPublicContent.copy.signOutEverywhereLabel });
  fireEvent.click(button);
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toBe(defaultPublicContent.copy.signOutEverywhereErrorMessage),
  );
  expect(button.hasAttribute("disabled")).toBe(false);
  fireEvent.click(button);
  await waitFor(() =>
    expect(screen.getByRole("status").textContent).toBe(defaultPublicContent.copy.signOutEverywhereSuccessMessage),
  );
  expect(calls).toBe(2);
});

test("shows the session-expired route state when sign-out everywhere returns 401", async () => {
  const { copy } = defaultPublicContent;
  harness.respondWith(() => new Response(null, { status: 401 }));
  const Page = harness.state.page;
  render(<Page />);
  fireEvent.click(await screen.findByRole("button", { name: copy.signOutEverywhereLabel }));
  await waitFor(() => expectSessionExpiredAlert(screen.getByRole("alert")));
  expect(screen.queryByRole("button", { name: copy.signOutEverywhereLabel })).toBeNull();
});
