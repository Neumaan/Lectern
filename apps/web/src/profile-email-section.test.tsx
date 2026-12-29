// @vitest-environment jsdom
import { defaultPublicContent, formatCopy, SIGN_OUT_PATH } from "@acme/config";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test } from "vitest";
import type { AccountProfile } from "./profile-email-section.tsx";
import { setupPageHarness } from "./tests/page-helpers.ts";

const harness = setupPageHarness(() => import("./profile-email-section.tsx"));
const copy = defaultPublicContent.copy;

const updatedProfile: AccountProfile = {
  displayName: "Grace",
  displayNameMaxLength: 80,
  email: "grace@new.example.test",
  avatarUrl: null,
  linkedMethods: ["email"],
};

type Handlers = {
  start?: (email: string) => Promise<{ status: "verification-sent"; email: string }>;
  verify?: (email: string, code: string) => Promise<AccountProfile>;
};

function renderSection(handlers: Handlers = {}) {
  const { ChangeEmailSection } = harness.state.page;
  const calls: string[] = [];
  const onStart = (email: string) => {
    calls.push(`start ${email}`);
    return handlers.start?.(email) ?? Promise.resolve({ status: "verification-sent" as const, email });
  };
  const onVerify = (email: string, code: string) => {
    calls.push(`verify ${email} ${code}`);
    return handlers.verify?.(email, code) ?? Promise.resolve(updatedProfile);
  };
  render(<ChangeEmailSection copy={copy} onStart={onStart} onVerify={onVerify} />);
  return calls;
}

function typeInto(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

async function reachCodeStep(email = "grace@new.example.test") {
  typeInto(copy.newEmailLabel, email);
  click(copy.sendEmailChangeCodeLabel);
  return screen.findByLabelText<HTMLInputElement>(copy.emailChangeCodeLabel);
}

test("rejects an address without @ locally, then sends the trimmed address", async () => {
  const calls = renderSection();
  typeInto(copy.newEmailLabel, "grace.example.test");
  click(copy.sendEmailChangeCodeLabel);
  expect([screen.getByRole("alert").textContent, calls]).toEqual([copy.emailChangeInvalidEmailMessage, []]);
  typeInto(copy.newEmailLabel, "grace@new.example.test ");
  expect(screen.queryByRole("alert")).toBeNull();
  click(copy.sendEmailChangeCodeLabel);
  await screen.findByLabelText(copy.emailChangeCodeLabel);
  const prompt = formatCopy(copy.emailChangeCodePrompt, { email: "grace@new.example.test" });
  expect(screen.getByText(prompt).tagName).toBe("P");
  expect(calls).toEqual(["start grace@new.example.test"]);
});

test("asks for a code before verifying and cancels back to an empty code", async () => {
  const calls = renderSection();
  await reachCodeStep();
  click(copy.verifyEmailChangeLabel);
  expect(screen.getByRole("alert").textContent).toBe(copy.emailChangeInvalidCodeMessage);
  typeInto(copy.emailChangeCodeLabel, "123");
  click(copy.cancelEmailChangeLabel);
  expect(screen.queryByLabelText(copy.emailChangeCodeLabel)).toBeNull();
  const codeInput = await reachCodeStep();
  expect([codeInput.value, calls]).toEqual(["", ["start grace@new.example.test", "start grace@new.example.test"]]);
});

test("offers a retry that resends the same address after a failed start", async () => {
  let attempts = 0;
  const calls = renderSection({
    start: (email) => {
      attempts += 1;
      return attempts === 1
        ? Promise.reject(new Error("socket hang up"))
        : Promise.resolve({ status: "verification-sent", email });
    },
  });
  typeInto(copy.newEmailLabel, "grace@new.example.test");
  click(copy.sendEmailChangeCodeLabel);
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(copy.emailChangeErrorMessage));
  click(copy.retryLabel);
  await screen.findByLabelText(copy.emailChangeCodeLabel);
  expect(calls).toEqual(["start grace@new.example.test", "start grace@new.example.test"]);
});

test("asks the customer to sign in again when verification needs a recent sign-in", async () => {
  const data = { code: "REVERIFICATION_REQUIRED", message: "Verify.", requestId: "req-r2" };
  renderSection({ verify: () => Promise.reject(Object.assign(new Error("Forbidden"), { status: 403, data })) });
  await reachCodeStep();
  typeInto(copy.emailChangeCodeLabel, "424242");
  click(copy.verifyEmailChangeLabel);
  await waitFor(() => expect(screen.getByRole("alert").textContent).toContain(copy.emailChangeReauthBody));
  const form = screen.getByRole("button", { name: copy.signInAgainLabel }).closest("form");
  expect([form?.getAttribute("action"), screen.queryByLabelText(copy.emailChangeCodeLabel)]).toEqual([
    SIGN_OUT_PATH,
    null,
  ]);
});

test("confirms the change, clears both drafts and hides the notice once a new address is typed", async () => {
  const calls = renderSection();
  await reachCodeStep();
  typeInto(copy.emailChangeCodeLabel, " 424242 ");
  click(copy.verifyEmailChangeLabel);
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe(copy.emailChangeSuccessMessage));
  expect(screen.getByLabelText<HTMLInputElement>(copy.newEmailLabel).value).toBe("");
  expect(calls).toEqual(["start grace@new.example.test", "verify grace@new.example.test 424242"]);
  typeInto(copy.newEmailLabel, "g");
  expect(screen.queryByRole("status")).toBeNull();
});
