// @vitest-environment jsdom
import { defaultPublicContent } from "@acme/config";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { setupPageHarness } from "./tests/page-helpers.ts";

const harness = setupPageHarness(() => import("./profile-email-forms.tsx"));

const { copy } = defaultPublicContent;
const calls: string[] = [];
const shared = { copy, busy: false, pending: false, failure: null };

test("the start form reports each typed address and shows a validation problem on the field", () => {
  calls.length = 0;
  const { StartEmailForm } = harness.state.page;
  const change = (value: string) => calls.push(value);
  const start = { ...shared, draftEmail: "", onEmailChange: change, onSubmit: () => undefined };
  const { rerender } = render(<StartEmailForm {...start} />);
  const field = screen.getByLabelText(copy.newEmailLabel);
  fireEvent.change(field, { target: { value: "new@lectern.test" } });
  expect(calls).toEqual(["new@lectern.test"]);
  expect(screen.queryByRole("alert")).toBeNull();

  rerender(<StartEmailForm {...start} failure={{ kind: "validation", message: "Enter an email." }} />);
  expect(screen.getByRole("alert").textContent).toBe("Enter an email.");
  rerender(<StartEmailForm {...start} busy pending />);
  const send = screen.getByRole("button", { name: copy.sendingEmailChangeCodeLabel });
  expect([send.hasAttribute("disabled"), field.hasAttribute("disabled")]).toEqual([true, true]);
});

test("the code form names the address, cancels, and retries a refused request", () => {
  calls.length = 0;
  const { VerifyEmailForm } = harness.state.page;
  const failure = {
    kind: "request" as const,
    message: "That code is incorrect.",
    error: new Error("refused"),
    retry: () => calls.push("retry"),
  };
  render(
    <VerifyEmailForm
      {...shared}
      draftCode="000000"
      email="new@lectern.test"
      failure={failure}
      onCancel={() => calls.push("cancel")}
      onCodeChange={(value) => calls.push(value)}
      onSubmit={() => undefined}
    />,
  );
  expect(screen.getByText(copy.emailChangeCodePrompt.replace("{email}", "new@lectern.test")).tagName).toBe("P");
  expect(screen.getByRole("alert").textContent).toContain("That code is incorrect.");
  fireEvent.change(screen.getByLabelText(copy.emailChangeCodeLabel), { target: { value: "424242" } });
  fireEvent.click(screen.getByRole("button", { name: copy.retryLabel }));
  fireEvent.click(screen.getByRole("button", { name: copy.cancelEmailChangeLabel }));
  expect(calls).toEqual(["424242", "retry", "cancel"]);
});
