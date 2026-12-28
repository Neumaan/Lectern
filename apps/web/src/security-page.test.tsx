// @vitest-environment jsdom
import {
  APP_ROUTES,
  SIGN_OUT_EVERYWHERE_PATH,
  defaultFeatures,
  defaultLocalization,
  defaultPublicContent,
} from "@acme/config";
import { screen, waitFor } from "@testing-library/dom";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { createFetchHarness } from "../../../tests/fakes/fetch-harness.ts";
import type { SecurityPage as SecurityPageComponent } from "./security-page.tsx";
import type { workspaceClient as WorkspaceClient } from "./workspace-client.ts";

const fetchHarness = createFetchHarness();
let SecurityPage: typeof SecurityPageComponent;
let workspaceClient: typeof WorkspaceClient;

beforeAll(async () => {
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "http://127.0.0.1:4321");
  vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1:3000");
  vi.stubGlobal("__SHELL_DEADLINE_MS__", 10_000);
  vi.stubGlobal("__SIGN_IN_HANDOFF_DEADLINE_MS__", 5_000);
  fetchHarness.install();
  ({ SecurityPage } = await import("./security-page.tsx"));
  ({ workspaceClient } = await import("./workspace-client.ts"));
}, 30_000);

afterEach(() => {
  cleanup();
  workspaceClient.queryClient.clear();
  fetchHarness.reset();
});

afterAll(() => {
  fetchHarness.restore();
  vi.unstubAllGlobals();
});

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: { "content-type": "application/json" } });
}

function shellResponse(url: string, content = defaultPublicContent) {
  if (url.includes("/workspace/content")) return jsonResponse({ json: content });
  if (url.includes("/workspace/features")) return jsonResponse({ json: defaultFeatures });
  if (url.includes("/workspace/localization")) return jsonResponse({ json: defaultLocalization });
  if (url.includes("/workspace/bootstrap"))
    return jsonResponse({ json: { appName: "Lectern", artifactTypes: [] } });
  return undefined;
}

test("renders published copy with one sign-out-all action, no session list, and shows the published result", async () => {
  const customContent = {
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
  fetchHarness.respondWith((input, init) => {
    const request = new Request(input, init);
    const meta = shellResponse(request.url, customContent);
    if (meta) return meta;
    if (new URL(request.url).pathname === SIGN_OUT_EVERYWHERE_PATH && request.method === "POST") {
      calls += 1;
      return new Response(null, { status: 204 });
    }
    return new Response("unexpected", { status: 404 });
  });

  render(<SecurityPage />);
  const button = await screen.findByRole("button", { name: "End all sessions" });
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Account security");
  expect(screen.getByText("End every active device session.")).not.toBeNull();
  expect(screen.queryByRole("list")).toBeNull();
  expect(screen.queryByRole("table")).toBeNull();

  fireEvent.click(button);
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Every device was signed out."));
  expect(calls).toBe(1);
  expect(screen.queryByRole("button", { name: "End all sessions" })).toBeNull();
  expect(screen.getByRole("link", { name: "Back to sign in" }).getAttribute("href")).toBe(APP_ROUTES.signIn);
});

test("shows a published error message and keeps the action available when revoking sessions fails", async () => {
  let calls = 0;
  fetchHarness.respondWith((input, init) => {
    const request = new Request(input, init);
    const meta = shellResponse(request.url);
    if (meta) return meta;
    if (new URL(request.url).pathname === SIGN_OUT_EVERYWHERE_PATH && request.method === "POST") {
      calls += 1;
      return calls === 1 ? new Response(null, { status: 503 }) : new Response(null, { status: 204 });
    }
    return new Response("unexpected", { status: 404 });
  });

  render(<SecurityPage />);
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
