// @vitest-environment jsdom
import type { EmailChallenge, SecondFactorChallenge } from "@acme/auth-browser";
import { defaultPublicContent } from "@acme/config";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { SignInForm } from "./sign-in-form.tsx";

afterEach(cleanup);

const copy = defaultPublicContent.signIn;
const methods = { emailCodeSignIn: true, googleSignIn: true };

/** An email challenge whose code leads to a staff second factor that accepts 135790 or backup code k7m2p9qa. */
function staffChallenge(
  calls: string[],
  backupCodes: boolean,
): EmailChallenge & { secondFactor: SecondFactorChallenge } {
  const secondFactor: SecondFactorChallenge = {
    backupCodes,
    verify(method, code) {
      calls.push(`${method}:${code}`);
      const accepted = ["authenticator:135790", "backup-code:k7m2p9qa"].includes(`${method}:${code}`);
      return Promise.resolve(
        accepted ? { kind: "signed-in", sessionToken: "staff-session" } : { kind: "incorrect" },
      );
    },
  };
  const sent = () => Promise.resolve("code-sent" as const);
  return {
    secondFactor,
    start: sent,
    resend: sent,
    verify: () => Promise.resolve({ kind: "second-factor", secondFactor }),
  };
}

async function fire(event: () => void) {
  await act(() => {
    event();
    return Promise.resolve();
  });
}

async function submit(label: string, value: string, times = 1) {
  const field = screen.getByLabelText(label);
  fireEvent.change(field, { target: { value } });
  const form = field.closest("form");
  if (form === null) throw new Error("The field is not inside a form.");
  // Repeated submissions land in one turn, before the first request settles.
  await fire(() => Array.from({ length: times }, () => fireEvent.submit(form)));
}

test("a staff email sign-in asks for the authenticator code, then accepts a backup code", async () => {
  const calls: string[] = [];
  const signedIn: string[] = [];
  const onSignedIn = (token: string) => Promise.resolve(signedIn.push(token) > 0);
  render(
    <SignInForm copy={copy} methods={methods} challenge={staffChallenge(calls, true)} onSignedIn={onSignedIn} />,
  );
  await submit("Email address", "staff@lectern.test");
  await submit("Verification code", "424242");
  expect(screen.getByText("Enter the 6-digit code from your authenticator app.").tagName).toBe("P");
  const authenticator = screen.getByLabelText("Authenticator code");
  expect(document.activeElement).toBe(authenticator);
  expect(authenticator.getAttribute("inputmode")).toBe("numeric");
  await submit("Authenticator code", "000000");
  expect(screen.getByRole("alert").textContent).toBe(
    "That code is incorrectEnter the code your authenticator app shows now.",
  );
  expect([document.activeElement === authenticator, authenticator.getAttribute("aria-invalid")]).toEqual([
    true,
    "true",
  ]);

  await fire(() => fireEvent.click(screen.getByRole("button", { name: "Use a backup code" })));
  const backup = screen.getByLabelText("Backup code");
  expect([
    screen.queryByRole("alert"),
    document.activeElement === backup,
    backup.getAttribute("autocomplete"),
  ]).toEqual([null, true, "off"]);
  await submit("Backup code", "u4t6y1zc");
  expect(screen.getByRole("alert").textContent).toBe(
    "That backup code didn't workEach backup code works once. Check the code or use another one.",
  );
  await submit("Backup code", " k7m2p9qa ", 2);
  expect(signedIn).toEqual(["staff-session"]);
  expect(screen.getByRole("button", { name: "Verifying…" }).hasAttribute("disabled")).toBe(true);
  expect(calls).toEqual(["authenticator:000000", "backup-code:u4t6y1zc", "backup-code:k7m2p9qa"]);
});

test("a staff Google sign-in opens on the authenticator step and offers backup codes only when enrolled", () => {
  const challenge = staffChallenge([], false);
  const onSignedIn = () => Promise.resolve(true);
  render(<SignInForm {...{ copy, methods, challenge, onSignedIn }} secondFactor={challenge.secondFactor} />);
  expect(document.activeElement).toBe(screen.getByLabelText("Authenticator code"));
  expect(screen.queryByLabelText("Email address")).toBeNull();
  expect(screen.queryByRole("button", { name: "Use a backup code" })).toBeNull();
});
