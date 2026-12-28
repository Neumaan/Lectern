import { expect, test } from "vitest";
import {
  APP_ROUTES,
  SIGN_IN_SESSION_PATH,
  SIGN_OUT_EVERYWHERE_PATH,
  SIGN_OUT_PATH,
  defaultFeatures,
  defaultPublicContent,
  formatCopy,
  mergeFeatures,
  mergePublicContent,
  projectPublicContent,
  signInIntro,
  signInProblemCopy,
} from "../../index.ts";

const settings = { appName: "Studio", artifactTypes: [{ key: "slides", label: "Slides", available: true }] };

test("serves sign-in copy and UI labels as published content sections", () => {
  expect(defaultPublicContent.signIn.heading).toBe("Sign in");
  expect(defaultPublicContent.signIn.sendCodeLabel).toBe("Send code");
  expect(defaultPublicContent.signIn.loadingMethods).toBe("Loading sign-in options…");
  expect(defaultPublicContent.uiLabels.close).toBe("Close");
  expect(defaultPublicContent.uiLabels.toggleSidebar).toBe("Toggle Sidebar");
  const projected = projectPublicContent({
    ...settings,
    signIn: { sendCodeLabel: "Email me a code" },
    uiLabels: { close: "Dismiss" },
  });
  expect(projected.signIn.sendCodeLabel).toBe("Email me a code");
  expect(projected.signIn.verifyLabel).toBe("Verify code");
  expect(projected.uiLabels.close).toBe("Dismiss");
  expect(projected.uiLabels.loading).toBe("Loading");
  expect(() => mergePublicContent({ uiLabels: { close: "<b>x</b>" } })).toThrow();
});

test("fills copy templates and rejects templates without their required tokens", () => {
  const prompt = formatCopy(defaultPublicContent.signIn.codePrompt, { codeLength: 6, email: "a@example.com" });
  expect(prompt).toBe("Enter the 6-digit code sent to a@example.com.");
  expect(formatCopy(defaultPublicContent.copy.titleTemplate, { heading: "Help", appName: "Lectern" })).toBe(
    "Help | Lectern",
  );
  expect(() => mergePublicContent({ signIn: { codePrompt: "Enter your code." } })).toThrow();
  expect(() => mergePublicContent({ signIn: { codePrompt: "Code for {email} from {secret}" } })).toThrow();
  expect(() => mergePublicContent({ copy: { titleTemplate: "{appName}" } })).toThrow();
});

test("offers only the sign-in methods the features enable", () => {
  expect(defaultFeatures.emailCodeSignIn).toBe(true);
  expect(defaultFeatures.googleSignIn).toBe(true);
  const copy = defaultPublicContent.signIn;
  expect(signInIntro(copy, defaultFeatures)).toBe("Approved testers can sign in with an email code or Google.");
  expect(signInIntro(copy, mergeFeatures({ googleSignIn: false }))).toBe(
    "Approved testers can sign in with an email code.",
  );
  expect(signInIntro(copy, mergeFeatures({ emailCodeSignIn: false }))).toBe(
    "Approved testers can sign in with Google.",
  );
  expect(() => mergeFeatures({ emailCodeSignIn: false, googleSignIn: false })).toThrow(
    "At least one sign-in method must stay enabled.",
  );
});

test("maps each sign-in problem to its title and body", () => {
  const copy = defaultPublicContent.signIn;
  expect(signInProblemCopy(copy, "not-approved")).toEqual({
    title: "This email can't sign in",
    body: "Only approved testers can sign in. Check the address or ask the owner for access.",
  });
  expect(signInProblemCopy(copy, "google-not-approved").title).toBe("This Google account can't sign in");
  expect(signInProblemCopy(copy, "cancelled").body).toBe("Try again or use an email code.");
  expect(signInProblemCopy(copy, "refused")).toEqual({
    title: "We can't create an account with this email",
    body: "Check the address, or sign in if you already have an account.",
  });
});

test("names the sign-in routes once", () => {
  expect(APP_ROUTES.signIn).toBe("/sign-in");
  expect(APP_ROUTES.security).toBe("/app/settings/security");
  expect(SIGN_IN_SESSION_PATH).toBe("/sign-in/session");
  expect(SIGN_OUT_PATH).toBe("/sign-out");
  expect(SIGN_OUT_EVERYWHERE_PATH).toBe("/sign-out/everywhere");
});

test("publishes security sign-out-everywhere copy", () => {
  expect(defaultPublicContent.copy.securityHeading).toBe("Security");
  expect(defaultPublicContent.copy.signOutEverywhereLabel).toBe("Sign out of all devices");
  expect(defaultPublicContent.copy.signOutEverywhereSuccessMessage).toBe(
    "You have been signed out of all devices.",
  );
  const projected = projectPublicContent({
    ...settings,
    copy: {
      signOutEverywhereLabel: "End all sessions",
      signOutEverywhereSuccessMessage: "All devices signed out.",
    },
  });
  expect(projected.copy.signOutEverywhereLabel).toBe("End all sessions");
  expect(projected.copy.signOutEverywhereSuccessMessage).toBe("All devices signed out.");
});

test("publishes session-expired recovery copy", () => {
  expect(defaultPublicContent.copy.sessionExpiredHeading).toBe("Your session has expired");
  expect(defaultPublicContent.copy.sessionExpiredBody).toBe("Sign in again to continue working.");
  expect(defaultPublicContent.copy.signInAgainLabel).toBe("Sign in again");
  const projected = projectPublicContent({
    ...settings,
    copy: { signInAgainLabel: "Reconnect" },
  });
  expect(projected.copy.signInAgainLabel).toBe("Reconnect");
  expect(projected.copy.sessionExpiredHeading).toBe("Your session has expired");
});

test("publishes rate-limit retry copy", () => {
  expect(defaultPublicContent.copy.rateLimitedHeading).toBe("Too many requests");
  expect(defaultPublicContent.copy.rateLimitedBody).toBe("Wait a moment, then try again.");
  const projected = projectPublicContent({
    ...settings,
    copy: { rateLimitedHeading: "Slow down" },
  });
  expect(projected.copy.rateLimitedHeading).toBe("Slow down");
  expect(projected.copy.rateLimitedBody).toBe("Wait a moment, then try again.");
});
