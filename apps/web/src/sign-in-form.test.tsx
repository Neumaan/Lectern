// @vitest-environment jsdom
import type { EmailChallenge, EmailCodeDelivery, EmailCodeVerification } from "@acme/auth-browser";
import { defaultFeatures, defaultPublicContent, type SignInCopy } from "@acme/config";
import { screen } from "@testing-library/dom";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { SignInForm } from "./sign-in-form.tsx";
import type { SessionHandoff } from "./sign-in-steps.tsx";
import { recordSignIns, submitField } from "./tests/page-helpers.ts";

afterEach(cleanup);

const copy = defaultPublicContent.signIn;
const bothMethods = { emailCodeSignIn: true, googleSignIn: true };

function scriptedChallenge(script: {
  start?: EmailCodeDelivery[];
  verify?: EmailCodeVerification[];
  resend?: EmailCodeDelivery[];
}) {
  const calls: string[] = [];
  const next = <T,>(queue: T[] | undefined, fallback: T) => Promise.resolve(queue?.shift() ?? fallback);
  const challenge: EmailChallenge = {
    start(email) {
      calls.push(`start:${email}`);
      return next(script.start, "code-sent");
    },
    resend() {
      calls.push("resend");
      return next(script.resend, "code-sent");
    },
    verify(code) {
      calls.push(`verify:${code}`);
      return next(script.verify, { kind: "incorrect" });
    },
  };
  return { challenge, calls };
}

async function click(name: string) {
  await act(() => {
    fireEvent.click(screen.getByRole("button", { name }));
    return Promise.resolve();
  });
}

function problem() {
  return screen.getByRole("alert").textContent;
}

test("rejects an unapproved email with an accessible error and keeps focus on the field", async () => {
  const { challenge, calls } = scriptedChallenge({ start: ["not-approved", "unavailable"] });
  render(
    <SignInForm
      copy={copy}
      methods={bothMethods}
      challenge={challenge}
      onSignedIn={() => Promise.resolve("navigating")}
    />,
  );
  const email = screen.getByLabelText("Email address");
  expect(document.activeElement).toBe(email);
  expect(email.getAttribute("type")).toBe("email");

  await submitField("Email address", "  someone@lectern.test ");
  expect(problem()).toBe(
    "This email can't sign inOnly approved testers can sign in. Check the address or ask the owner for access.",
  );
  expect(email.getAttribute("aria-invalid")).toBe("true");
  expect(email.getAttribute("aria-describedby")).toBe("sign-in-problem");
  expect(document.activeElement).toBe(email);
  const offer = () => screen.queryByRole("link", { name: "New here? Create an account" });
  expect(offer()?.getAttribute("href")).toBe("/sign-up");

  await submitField("Email address", "tester@lectern.test");
  expect(problem()).toBe("Sign-in is unavailableTry again in a moment.");
  expect(offer()).toBeNull();
  expect(calls).toEqual(["start:someone@lectern.test", "start:tester@lectern.test"]);
});

function renderSignIn(verify: EmailCodeVerification[]) {
  const scripted = scriptedChallenge({ verify });
  const { signedIn, onSignedIn } = recordSignIns();
  render(<SignInForm copy={copy} methods={bothMethods} challenge={scripted.challenge} onSignedIn={onSignedIn} />);
  return { calls: scripted.calls, signedIn };
}

test("moves through incorrect, expired and resent code states with focus on the next action", async () => {
  const { calls } = renderSignIn([{ kind: "incorrect" }, { kind: "expired" }]);
  await submitField("Email address", "tester@lectern.test");
  const code = screen.getByLabelText("Verification code");
  expect(screen.getByText("Enter the 6-digit code sent to tester@lectern.test.")).not.toBeNull();
  expect(document.activeElement).toBe(code);
  expect(code.getAttribute("autocomplete")).toBe("one-time-code");

  await submitField("Verification code", "000000");
  expect(problem()).toBe("That code is incorrectCheck the code in your email and try again.");
  expect(document.activeElement).toBe(code);

  await submitField("Verification code", "111111");
  expect(problem()).toBe("That code has expiredSend a new code to continue.");
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Send a new code" }));

  await click("Send a new code");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByRole("status").textContent).toBe("We sent a new code.Codes expire after a few minutes.");
  expect(calls).toEqual(["start:tester@lectern.test", "verify:000000", "verify:111111", "resend"]);
});

test("a verified code hands over the session and keeps the form locked while the workspace opens", async () => {
  const { calls, signedIn } = renderSignIn([{ kind: "signed-in", sessionToken: "browser-session" }]);
  await submitField("Email address", "tester@lectern.test");
  await submitField("Verification code", "424242");
  expect(signedIn).toEqual(["browser-session"]);
  expect(screen.getByRole("button", { name: "Verifying…" }).hasAttribute("disabled")).toBe(true);
  expect(screen.getByLabelText("Verification code").hasAttribute("disabled")).toBe(true);
  expect(calls).toEqual(["start:tester@lectern.test", "verify:424242"]);
});

test("a repeated submission while a request is pending sends one challenge", async () => {
  let deliver: (delivery: EmailCodeDelivery) => void = () => undefined;
  const calls: string[] = [];
  const challenge: EmailChallenge = {
    start(email) {
      calls.push(email);
      return new Promise((resolve) => {
        deliver = resolve;
      });
    },
    resend: () => Promise.resolve("code-sent"),
    verify: () => Promise.resolve({ kind: "incorrect" }),
  };
  render(
    <SignInForm
      copy={copy}
      methods={bothMethods}
      challenge={challenge}
      onSignedIn={() => Promise.resolve("navigating")}
    />,
  );
  fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "tester@lectern.test" } });
  const form = screen.getByLabelText("Email address").closest("form");
  if (form === null) throw new Error("The email field is not inside a form.");
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect(calls).toEqual(["tester@lectern.test"]);
  expect(screen.getByRole("button", { name: "Sending code…" }).hasAttribute("disabled")).toBe(true);
  expect(form.getAttribute("aria-busy")).toBe("true");
  await act(() => {
    deliver("code-sent");
    return Promise.resolve();
  });
  expect(screen.getByLabelText("Verification code")).not.toBeNull();
});

test("a workspace session that cannot start says why and starts over with a new code", async () => {
  const session = { kind: "signed-in", sessionToken: "browser-session" } as const;
  const { challenge, calls } = scriptedChallenge({ verify: [session, session] });
  const handoffs: SessionHandoff[] = ["rate-limited", "unavailable"];
  render(
    <SignInForm
      copy={copy}
      methods={bothMethods}
      challenge={challenge}
      onSignedIn={() => Promise.resolve(handoffs.shift() ?? "navigating")}
    />,
  );
  await submitField("Email address", "tester@lectern.test");
  await submitField("Verification code", "424242");
  expect(problem()).toBe("Too many sign-in attemptsWait a moment, then try again.");
  expect(document.activeElement).toBe(screen.getByLabelText("Email address"));

  await submitField("Email address", "tester@lectern.test");
  await submitField("Verification code", "535353");
  expect(problem()).toBe("Sign-in is unavailableTry again in a moment.");
  expect(calls).toEqual([
    "start:tester@lectern.test",
    "verify:424242",
    "start:tester@lectern.test",
    "verify:535353",
  ]);
});

const publishedCopy: SignInCopy = {
  ...copy,
  emailLabel: "Work email",
  sendCodeLabel: "Email me a code",
  codePrompt: "Type the {codeLength} digits we mailed to {email}.",
  codeLabel: "One-time code",
  verifyLabel: "Check code",
  changeEmailLabel: "Change address",
  resendCodeLabel: "Mail another code",
  codeResentTitle: "Another code is on its way.",
  codeResentBody: "Use the newest code.",
  notApprovedTitle: "Not on the list",
  notApprovedBody: "Ask the studio owner.",
  incorrectTitle: "Wrong code",
  incorrectBody: "Look again.",
  googleLabel: "Use Google",
};

test("renders the published sign-in copy, with the code length and address in the prompt", async () => {
  const { challenge } = scriptedChallenge({
    start: ["not-approved", "code-sent"],
    verify: [{ kind: "incorrect" }],
  });
  render(
    <SignInForm
      copy={publishedCopy}
      methods={bothMethods}
      challenge={challenge}
      startGoogle={() => Promise.resolve("redirecting")}
      onSignedIn={() => Promise.resolve("navigating")}
    />,
  );
  expect(screen.getByRole("button", { name: "Use Google" })).not.toBeNull();
  await submitField("Work email", "someone@lectern.test");
  expect(problem()).toBe("Not on the listAsk the studio owner.");

  await click("Email me a code");
  expect(screen.getByText("Type the 6 digits we mailed to someone@lectern.test.").tagName).toBe("P");
  await submitField("One-time code", "000000");
  expect(problem()).toBe("Wrong codeLook again.");
  expect(screen.getByRole("button", { name: "Check code" })).not.toBeNull();
  await click("Mail another code");
  expect(screen.getByRole("status").textContent).toBe("Another code is on its way.Use the newest code.");
  expect(screen.getByRole("button", { name: "Change address" })).not.toBeNull();
});

test("offers only the sign-in methods the published features enable", () => {
  const { challenge } = scriptedChallenge({});
  const props = {
    copy,
    challenge,
    startGoogle: () => Promise.resolve("redirecting" as const),
    onSignedIn: () => Promise.resolve("navigating" as const),
  };
  const googleOnly = { ...defaultFeatures, emailCodeSignIn: false };
  const { rerender } = render(<SignInForm {...props} methods={googleOnly} />);
  expect(screen.queryByLabelText("Email address")).toBeNull();
  expect(screen.queryByRole("button", { name: "Send code" })).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Continue with Google" }));

  rerender(<SignInForm {...props} methods={{ ...defaultFeatures, googleSignIn: false }} />);
  expect(screen.getByLabelText("Email address")).not.toBeNull();
  expect(screen.queryByRole("button", { name: "Continue with Google" })).toBeNull();

  cleanup();
  render(<SignInForm {...props} initialProblem="cancelled" methods={googleOnly} />);
  expect(problem()).toBe("Google sign-in was cancelledTry again or use an email code.");
});
