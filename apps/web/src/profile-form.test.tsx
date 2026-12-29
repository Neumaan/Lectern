// @vitest-environment jsdom
import { defaultPublicContent, formatCopy } from "@acme/config";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test } from "vitest";
import type { AccountProfile } from "./profile-email-section.tsx";
import { setupPageHarness } from "./tests/page-helpers.ts";

const { copy } = defaultPublicContent;
const harness = setupPageHarness(() => import("./profile-form.tsx"));
const blankProfile: AccountProfile = {
  displayName: "",
  displayNameMaxLength: 4,
  email: null,
  avatarUrl: null,
  linkedMethods: [],
};

function renderForm(initialProfile: AccountProfile, onSave = (name: string) => Promise.resolve(withName(name))) {
  const { ProfileForm } = harness.state.page;
  const view = render(
    <ProfileForm
      copy={copy}
      initialProfile={initialProfile}
      onSave={onSave}
      onStartEmailChange={(email) => Promise.resolve({ status: "verification-sent", email })}
      onVerifyEmailChange={(email) => Promise.resolve({ ...initialProfile, email })}
    />,
  );
  const avatar = view.container.querySelector('[data-slot="avatar"]');
  return {
    avatarText: avatar?.textContent,
    nameInput: screen.getByLabelText<HTMLInputElement>(copy.displayNameLabel),
  };
}

function withName(displayName: string): AccountProfile {
  return { ...blankProfile, displayName, email: "ada@example.test" };
}

const saveName = () => fireEvent.click(screen.getByRole("button", { name: copy.saveProfileLabel }));

test("explains a profile with no name, verified email or linked sign-in method", () => {
  const { avatarText } = renderForm(blankProfile);
  expect([avatarText, screen.getByTestId("profile-email").textContent]).toEqual([
    "?",
    copy.verifiedEmailUnavailableMessage,
  ]);
  expect(screen.getByText(copy.linkedMethodsUnavailableMessage).tagName).toBe("P");
  expect(screen.queryByRole("list", { name: copy.linkedMethodsLabel })).toBeNull();
});

test("falls back to the email initial and lists each linked method by its published label", () => {
  const { avatarText } = renderForm({
    ...blankProfile,
    email: " zed@example.test",
    linkedMethods: ["google", "email"],
  });
  const methods = screen.getByRole("list", { name: copy.linkedMethodsLabel });
  expect(avatarText).toBe("Z");
  expect(Array.from(methods.querySelectorAll("li"), (item) => item.textContent)).toEqual([
    copy.linkedMethodGoogleLabel,
    copy.linkedMethodEmailLabel,
  ]);
});

test("counts the trimmed display name and flags it live once it passes the limit", () => {
  const { nameInput } = renderForm(blankProfile);
  fireEvent.change(nameInput, { target: { value: "  Ada  " } });
  expect([
    screen.getByText(formatCopy(copy.displayNameCounter, { count: 3, max: 4 })).id,
    nameInput.getAttribute("aria-invalid"),
  ]).toEqual(["display-name-count", "false"]);
  fireEvent.change(nameInput, { target: { value: "Grace" } });
  expect([
    document.getElementById("display-name-error")?.textContent,
    nameInput.getAttribute("aria-invalid"),
  ]).toEqual([formatCopy(copy.displayNameTooLongMessage, { max: 4 }), "true"]);
  expect(nameInput.getAttribute("aria-describedby")).toBe(
    "display-name-description display-name-count display-name-error",
  );
});

test("saves the trimmed name, shows it in the header and caches the stored profile", async () => {
  const saved: string[] = [];
  renderForm(withName("Ada"), (name) => {
    saved.push(name);
    return Promise.resolve(withName(name));
  });
  fireEvent.change(screen.getByLabelText(copy.displayNameLabel), { target: { value: " Ida " } });
  saveName();
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe(copy.profileSavedMessage));
  const { client } = harness.state;
  expect([saved, screen.getByText("Ida").tagName]).toEqual([["Ida"], "P"]);
  expect(client.queryClient.getQueryData(["account", "profile"])).toEqual(withName("Ida"));
});

test("names the display-name problem the API found, or the published fallback for other failures", async () => {
  const data = {
    code: "VALIDATION_ERROR",
    message: "Check the fields.",
    requestId: "req-n1",
    issues: [{ path: "displayName", message: "server text", code: "required" }],
  };
  let attempts = 0;
  renderForm(withName("Ada"), () => {
    attempts += 1;
    const error = attempts === 1 ? Object.assign(new Error("Bad request"), { data }) : new Error("socket hang up");
    return Promise.reject(error);
  });
  saveName();
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(copy.displayNameRequiredMessage));
  saveName();
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(copy.profileSaveErrorMessage));
  expect(screen.getByLabelText<HTMLInputElement>(copy.displayNameLabel).value).toBe("Ada");
});

test("shows and caches the verified email once the email change completes", async () => {
  renderForm(withName("Ada"));
  fireEvent.change(screen.getByLabelText(copy.newEmailLabel), { target: { value: "ada@new.example.test" } });
  fireEvent.click(screen.getByRole("button", { name: copy.sendEmailChangeCodeLabel }));
  fireEvent.change(await screen.findByLabelText(copy.emailChangeCodeLabel), { target: { value: "424242" } });
  fireEvent.click(screen.getByRole("button", { name: copy.verifyEmailChangeLabel }));
  await waitFor(() => expect(screen.getByTestId("profile-email").textContent).toBe("ada@new.example.test"));
  const { client } = harness.state;
  expect(client.queryClient.getQueryData(["account", "profile"])).toEqual({
    ...withName("Ada"),
    email: "ada@new.example.test",
  });
});
