// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { InputOTP, InputOTPGroup, InputOTPSeparator, InputOTPSlot } from "../../index.ts";

afterEach(cleanup);

test("renders composable InputOTP parts with separator", async () => {
  const user = userEvent.setup();
  render(
    <InputOTP aria-label="PIN" length={2}>
      <InputOTPGroup>
        <InputOTPSlot />
      </InputOTPGroup>
      <InputOTPSeparator />
      <InputOTPGroup>
        <InputOTPSlot aria-label="PIN digit 2" />
      </InputOTPGroup>
    </InputOTP>,
  );
  const first = screen.getByLabelText("PIN", { selector: "input" });
  const second = screen.getByLabelText("PIN digit 2");
  expect(first.getAttribute("data-slot")).toBe("input-otp-slot");
  expect(document.querySelector('[data-slot="input-otp-separator"]')?.getAttribute("aria-hidden")).toBe("true");
  await user.type(first, "42");
  if (!(first instanceof HTMLInputElement) || !(second instanceof HTMLInputElement)) {
    throw new Error("Expected OTP input elements.");
  }
  expect(first.value).toBe("4");
  expect(second.value).toBe("2");
});
