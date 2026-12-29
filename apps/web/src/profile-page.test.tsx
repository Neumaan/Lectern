// @vitest-environment jsdom
import { defaultPublicContent, SIGN_OUT_PATH } from "@acme/config";
import { screen, waitFor } from "@testing-library/dom";
import { fireEvent, render } from "@testing-library/react";
import { expect, test } from "vitest";
import {
  expectRateLimitedAlert,
  expectSessionExpiredAlert,
  setupPageHarness,
  rpcJson,
  validationErrorRpc,
} from "./tests/page-helpers.ts";

const harness = setupPageHarness(async () => (await import("./profile-page.tsx")).ProfilePage);

const googleProfile = {
  displayName: "Ada Lovelace",
  displayNameMaxLength: 80,
  email: "ada@example.test",
  avatarUrl: "https://lh3.googleusercontent.com/a/ada-photo",
  linkedMethods: ["email", "google"] as const,
};

function renderProfile() {
  const Page = harness.state.page;
  return render(<Page />);
}

test("renders read-only email, linked methods, saves display name and persists on reload", async () => {
  const custom = {
    ...defaultPublicContent,
    copy: {
      ...defaultPublicContent.copy,
      profileHeading: "Your profile",
      saveProfileLabel: "Save name",
      profileSavedMessage: "Profile updated",
    },
  };
  const updates: string[] = [];
  let saved = googleProfile;
  harness.respondWith(async (req) => {
    if (req.url.endsWith("/profile/get")) return rpcJson(saved);
    updates.push(await req.text());
    saved = { ...googleProfile, displayName: "Ada L." };
    return rpcJson(saved);
  }, custom);
  const view = renderProfile();
  const input = await screen.findByLabelText<HTMLInputElement>(defaultPublicContent.copy.displayNameLabel);
  expect([
    screen.getByRole("heading", { level: 1 }).textContent,
    screen.getByTestId("profile-email").textContent,
  ]).toEqual(["Your profile", "ada@example.test"]);
  expect(document.querySelector('input[type="file"]')).toBeNull();
  fireEvent.change(input, { target: { value: "  Ada L.  " } });
  fireEvent.click(screen.getByRole("button", { name: "Save name" }));
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Profile updated"));
  expect(updates).toEqual([JSON.stringify({ json: { displayName: "Ada L." } })]);
  view.unmount();
  harness.state.client.queryClient.clear();
  renderProfile();
  expect((await screen.findByLabelText<HTMLInputElement>(defaultPublicContent.copy.displayNameLabel)).value).toBe(
    "Ada L.",
  );
});

test("validates empty and overly long display names client-side", async () => {
  const shortProfile = { ...googleProfile, displayNameMaxLength: 12, avatarUrl: null };
  harness.respondWith(() => rpcJson(shortProfile));
  renderProfile();
  const input = await screen.findByLabelText<HTMLInputElement>(defaultPublicContent.copy.displayNameLabel);
  fireEvent.change(input, { target: { value: "   " } });
  fireEvent.click(screen.getByRole("button", { name: defaultPublicContent.copy.saveProfileLabel }));
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toBe(defaultPublicContent.copy.displayNameRequiredMessage),
  );
  fireEvent.change(input, { target: { value: "x".repeat(13) } });
  fireEvent.click(screen.getByRole("button", { name: defaultPublicContent.copy.saveProfileLabel }));
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toBe("Display name must be 12 characters or fewer."),
  );
});

async function startEmailChange() {
  fireEvent.change(await screen.findByLabelText(defaultPublicContent.copy.newEmailLabel), {
    target: { value: "new@example.test" },
  });
  fireEvent.click(screen.getByRole("button", { name: defaultPublicContent.copy.sendEmailChangeCodeLabel }));
}

test("changes the sign-in email via verification code and updates displayed email", async () => {
  const bodies: string[] = [];
  let verifyAttempts = 0;
  harness.respondWith(async (req) => {
    if (req.url.endsWith("/profile/get")) return rpcJson(googleProfile);
    bodies.push(await req.text());
    if (req.url.endsWith("/email/change"))
      return rpcJson({ status: "verification-sent", email: "new@example.test" });
    verifyAttempts += 1;
    return verifyAttempts === 1
      ? validationErrorRpc("code", { code: "incorrect" }, "req-code-1")
      : rpcJson({ ...googleProfile, email: "new@example.test" });
  });
  renderProfile();
  await startEmailChange();
  const codeInput = await screen.findByLabelText(defaultPublicContent.copy.emailChangeCodeLabel);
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
  expect(bodies).toHaveLength(3);
});

test("asks customer to sign in again when email change requires recent sign-in", async () => {
  harness.respondWith((req) =>
    req.url.endsWith("/profile/get")
      ? rpcJson(googleProfile)
      : rpcJson(
          {
            defined: true,
            code: "FORBIDDEN",
            status: 403,
            message: "Verify.",
            data: { code: "REVERIFICATION_REQUIRED", message: "Verify.", requestId: "req-r1" },
          },
          403,
        ),
  );
  renderProfile();
  await startEmailChange();
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toContain(defaultPublicContent.copy.emailChangeReauthHeading),
  );
  const form = screen.getByRole("button", { name: defaultPublicContent.copy.signInAgainLabel }).closest("form");
  expect([form?.getAttribute("action"), form?.getAttribute("method")]).toEqual([SIGN_OUT_PATH, "post"]);
});

test("renders SessionExpired on 401 and RateLimitNotice on 429 during load and save", async () => {
  harness.respondWith(() => rpcJson({ code: "UNAUTHORIZED", message: "Authentication required." }, 401));
  const view = renderProfile();
  await waitFor(() => expectSessionExpiredAlert(screen.getByRole("alert")));
  view.unmount();
  harness.state.client.queryClient.clear();

  let reads = 0;
  harness.respondWith((req) => {
    if (req.url.endsWith("/profile/get")) {
      reads += 1;
      return reads === 1
        ? new Response("{}", { status: 429, headers: { "content-type": "application/json" } })
        : rpcJson(googleProfile);
    }
    return new Response("{}", { status: 429, headers: { "content-type": "application/json" } });
  });
  renderProfile();
  await waitFor(() => expectRateLimitedAlert(screen.getByRole("alert")));
  fireEvent.click(screen.getByRole("button", { name: defaultPublicContent.copy.retryLabel }));
  const input = await screen.findByLabelText<HTMLInputElement>(defaultPublicContent.copy.displayNameLabel);
  fireEvent.change(input, { target: { value: "Grace Hopper" } });
  fireEvent.click(screen.getByRole("button", { name: defaultPublicContent.copy.saveProfileLabel }));
  await waitFor(() => expectRateLimitedAlert(screen.getByRole("alert")));
  expect(input.value).toBe("Grace Hopper");
});
