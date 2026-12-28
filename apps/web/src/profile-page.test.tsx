// @vitest-environment jsdom
import { defaultFeatures, defaultLocalization, defaultPublicContent, SIGN_OUT_PATH } from "@acme/config";
import { screen, waitFor } from "@testing-library/dom";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { createFetchHarness } from "../../../tests/fakes/fetch-harness.ts";
import type { ProfilePage as ProfilePageComponent } from "./profile-page.tsx";
import type { workspaceClient as WorkspaceClient } from "./workspace-client.ts";

const fetchHarness = createFetchHarness();
let ProfilePage: typeof ProfilePageComponent;
let workspaceClient: typeof WorkspaceClient;

beforeAll(async () => {
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "http://127.0.0.1:4321");
  vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1:3000");
  vi.stubGlobal("__SHELL_DEADLINE_MS__", 10_000);
  fetchHarness.install();
  ({ ProfilePage } = await import("./profile-page.tsx"));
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

const googleProfile = {
  displayName: "Ada Lovelace",
  displayNameMaxLength: 80,
  email: "ada@example.test",
  avatarUrl: "https://lh3.googleusercontent.com/a/ada-photo",
  linkedMethods: ["email", "google"] as const,
};

test("renders read-only email, linked methods, avatar fallback without upload and saves display name", async () => {
  const customContent = {
    ...defaultPublicContent,
    copy: {
      ...defaultPublicContent.copy,
      profileHeading: "Your profile",
      saveProfileLabel: "Save name",
      profileSavedMessage: "Profile updated",
    },
  };
  const updates: string[] = [];
  let savedProfile = googleProfile;
  fetchHarness.respondWith(async (input, init) => {
    const request = new Request(input, init);
    const meta = shellResponse(request.url, customContent);
    if (meta) return meta;
    if (request.url.endsWith("/private/rpc/account/profile/get")) {
      return jsonResponse({ json: savedProfile });
    }
    if (request.url.endsWith("/private/rpc/account/profile/update")) {
      updates.push(await request.text());
      savedProfile = { ...googleProfile, displayName: "Ada L." };
      return jsonResponse({ json: savedProfile });
    }
    return new Response("unexpected", { status: 404 });
  });

  const view = render(<ProfilePage />);
  const input = await screen.findByLabelText<HTMLInputElement>(defaultPublicContent.copy.displayNameLabel);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Your profile");
  expect(input.value).toBe("Ada Lovelace");
  expect(screen.getByTestId("profile-email").textContent).toBe("ada@example.test");
  expect(screen.getByText(defaultPublicContent.copy.linkedMethodEmailLabel)).not.toBeNull();
  expect(screen.getByText(defaultPublicContent.copy.linkedMethodGoogleLabel)).not.toBeNull();
  expect(document.querySelector('input[type="file"]')).toBeNull();
  expect(screen.getByText("12 / 80")).not.toBeNull();

  fireEvent.change(input, { target: { value: "  Ada L.  " } });
  expect(screen.getByText("6 / 80")).not.toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Save name" }));
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Profile updated"));
  expect(updates).toEqual([JSON.stringify({ json: { displayName: "Ada L." } })]);
  expect(input.value).toBe("Ada L.");

  // Simulate a page reload by clearing the query cache and remounting.
  view.unmount();
  workspaceClient.queryClient.clear();
  render(<ProfilePage />);
  const reloadedInput = await screen.findByLabelText<HTMLInputElement>(defaultPublicContent.copy.displayNameLabel);
  expect(reloadedInput.value).toBe("Ada L.");
});

test("validates empty and overly long display names client-side and keeps entered text", async () => {
  const updates: string[] = [];
  const shortLimitProfile = { ...googleProfile, displayNameMaxLength: 12, avatarUrl: null };
  fetchHarness.respondWith(async (input, init) => {
    const request = new Request(input, init);
    const meta = shellResponse(request.url);
    if (meta) return meta;
    if (request.url.endsWith("/private/rpc/account/profile/get")) {
      return jsonResponse({ json: shortLimitProfile });
    }
    if (request.url.endsWith("/private/rpc/account/profile/update")) {
      updates.push(await request.text());
      return jsonResponse({ json: shortLimitProfile });
    }
    return new Response("unexpected", { status: 404 });
  });

  render(<ProfilePage />);
  const input = await screen.findByLabelText<HTMLInputElement>(defaultPublicContent.copy.displayNameLabel);

  fireEvent.change(input, { target: { value: "   " } });
  fireEvent.click(screen.getByRole("button", { name: defaultPublicContent.copy.saveProfileLabel }));
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toBe(defaultPublicContent.copy.displayNameRequiredMessage),
  );
  expect(input.getAttribute("aria-invalid")).toBe("true");
  expect(updates).toEqual([]);

  const tooLong = "x".repeat(13);
  fireEvent.change(input, { target: { value: tooLong } });
  expect(screen.getByText("13 / 12")).not.toBeNull();
  expect(screen.getByText("Display name must be 12 characters or fewer.")).not.toBeNull();
  fireEvent.click(screen.getByRole("button", { name: defaultPublicContent.copy.saveProfileLabel }));
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toBe("Display name must be 12 characters or fewer."),
  );
  expect(input.value).toBe(tooLong);
  expect(updates).toEqual([]);
});

test("keeps input when save fails and retries after a load error", async () => {
  let reads = 0;
  fetchHarness.respondWith((input) => {
    const url = input instanceof Request ? input.url : String(input);
    const meta = shellResponse(url);
    if (meta) return meta;
    if (url.endsWith("/private/rpc/account/profile/get")) {
      reads += 1;
      return reads === 1 ? new Response("down", { status: 503 }) : jsonResponse({ json: googleProfile });
    }
    if (url.endsWith("/private/rpc/account/profile/update")) {
      return new Response("boom", { status: 500 });
    }
    return new Response("unexpected", { status: 404 });
  });

  render(<ProfilePage />);
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toBe(defaultPublicContent.copy.profileLoadErrorMessage),
  );
  fireEvent.click(screen.getByRole("button", { name: defaultPublicContent.copy.retryLabel }));
  const input = await screen.findByLabelText<HTMLInputElement>(defaultPublicContent.copy.displayNameLabel);
  expect(reads).toBe(2);

  fireEvent.change(input, { target: { value: "Grace Hopper" } });
  fireEvent.click(screen.getByRole("button", { name: defaultPublicContent.copy.saveProfileLabel }));
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toBe(defaultPublicContent.copy.profileSaveErrorMessage),
  );
  expect(input.value).toBe("Grace Hopper");
});

test("changes the sign-in email via verification code and updates the displayed email", async () => {
  const requests: { url: string; body: string }[] = [];
  let verifyAttempts = 0;
  fetchHarness.respondWith(async (input, init) => {
    const request = new Request(input, init);
    const meta = shellResponse(request.url);
    if (meta) return meta;
    if (request.url.endsWith("/private/rpc/account/profile/get")) {
      return jsonResponse({ json: googleProfile });
    }
    if (request.url.endsWith("/private/rpc/account/profile/email/change")) {
      requests.push({ url: request.url, body: await request.text() });
      return jsonResponse({ json: { status: "verification-sent", email: "new@example.test" } });
    }
    if (request.url.endsWith("/private/rpc/account/profile/email/verify")) {
      requests.push({ url: request.url, body: await request.text() });
      verifyAttempts += 1;
      if (verifyAttempts === 1) {
        return jsonResponse(
          {
            json: {
              defined: true,
              code: "BAD_REQUEST",
              status: 400,
              message: "Check the highlighted fields and try again.",
              data: {
                code: "VALIDATION_ERROR",
                message: "Check the highlighted fields and try again.",
                requestId: "req-code-1",
                issues: [{ path: "code", message: "That code is incorrect. Check the code and try again." }],
              },
            },
          },
          400,
        );
      }
      return jsonResponse({ json: { ...googleProfile, email: "new@example.test" } });
    }
    return new Response("unexpected", { status: 404 });
  });

  render(<ProfilePage />);
  const emailInput = await screen.findByLabelText<HTMLInputElement>(defaultPublicContent.copy.newEmailLabel);
  fireEvent.change(emailInput, { target: { value: "new@example.test" } });
  fireEvent.click(screen.getByRole("button", { name: defaultPublicContent.copy.sendEmailChangeCodeLabel }));

  const codeInput = await screen.findByLabelText<HTMLInputElement>(defaultPublicContent.copy.emailChangeCodeLabel);
  fireEvent.change(codeInput, { target: { value: "000000" } });
  fireEvent.click(screen.getByRole("button", { name: defaultPublicContent.copy.verifyEmailChangeLabel }));
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toBe("That code is incorrect. Check the code and try again."),
  );

  fireEvent.change(codeInput, { target: { value: "424242" } });
  fireEvent.click(screen.getByRole("button", { name: defaultPublicContent.copy.verifyEmailChangeLabel }));
  await waitFor(() =>
    expect(screen.getByRole("status").textContent).toBe(defaultPublicContent.copy.emailChangeSuccessMessage),
  );
  expect(screen.getByTestId("profile-email").textContent).toBe("new@example.test");
  expect(requests.map((item) => item.body)).toEqual([
    JSON.stringify({ json: { email: "new@example.test" } }),
    JSON.stringify({ json: { email: "new@example.test", code: "000000" } }),
    JSON.stringify({ json: { email: "new@example.test", code: "424242" } }),
  ]);
});

test("asks the customer to sign in again when email change requires recent sign-in", async () => {
  fetchHarness.respondWith((input) => {
    const url = input instanceof Request ? input.url : String(input);
    const meta = shellResponse(url);
    if (meta) return meta;
    if (url.endsWith("/private/rpc/account/profile/get")) {
      return jsonResponse({ json: googleProfile });
    }
    if (url.endsWith("/private/rpc/account/profile/email/change")) {
      return jsonResponse(
        {
          json: {
            defined: true,
            code: "FORBIDDEN",
            status: 403,
            message: "Verify your second factor again to continue.",
            data: {
              code: "REVERIFICATION_REQUIRED",
              message: "Verify your second factor again to continue.",
              requestId: "req-reauth-1",
            },
          },
        },
        403,
      );
    }
    return new Response("unexpected", { status: 404 });
  });

  render(<ProfilePage />);
  const emailInput = await screen.findByLabelText<HTMLInputElement>(defaultPublicContent.copy.newEmailLabel);
  fireEvent.change(emailInput, { target: { value: "new@example.test" } });
  fireEvent.click(screen.getByRole("button", { name: defaultPublicContent.copy.sendEmailChangeCodeLabel }));

  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toContain(defaultPublicContent.copy.emailChangeReauthHeading),
  );
  expect(screen.getByRole("alert").textContent).toContain(defaultPublicContent.copy.emailChangeReauthBody);
  const signInAgainButton = screen.getByRole("button", { name: defaultPublicContent.copy.signInAgainLabel });
  const form = signInAgainButton.closest("form");
  expect(form?.getAttribute("action")).toBe(SIGN_OUT_PATH);
  expect(form?.getAttribute("method")).toBe("post");
});
