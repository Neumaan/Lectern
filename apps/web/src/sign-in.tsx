import { createClerkSignIn } from "@acme/auth-browser";
import type { SecondFactorChallenge } from "@acme/auth-browser";
import {
  APP_ROUTES,
  BILLING_SIGN_IN_PATH,
  GOOGLE_SIGN_IN_CALLBACK_PATH,
  SIGN_IN_SESSION_PATH,
  signInIntro,
} from "@acme/config";
import type { SignInProblem } from "@acme/config";
import { safeFetch } from "@acme/http";
import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { SignInForm } from "./sign-in-form.tsx";
import { SignUpInvitation } from "./sign-up-invitation.tsx";
import { reportFallback } from "./bounded-read.ts";
import type { SessionHandoff } from "./sign-in-steps.tsx";
import { applyThemePreference } from "./theme-preference.ts";
import { createWorkspaceAccountClient } from "./workspace-client.ts";
import { WorkspacePalette } from "./workspace-palette.tsx";
import { useRuntimeShell, WorkspaceScreen } from "./workspace-screen.tsx";
import "./styles.css";

declare const __CLERK_PUBLISHABLE_KEY__: string;
/** `limitsFor("workspaceAccess").handoffDeadlineMs` of the deployment, passed in by the build. */
declare const __SIGN_IN_HANDOFF_DEADLINE_MS__: number;
/** `limitsFor("workspaceAccess").clerkRequestDeadlineMs` of the deployment, passed in by the build. */
declare const __SIGN_IN_CLERK_DEADLINE_MS__: number;

// Only a fixed billing marker survives Google's round trip. Never follow a supplied URL.
const googleReturnKey = "sign-in.google.return-to-billing";
const returningFromGoogle = window.location.pathname === GOOGLE_SIGN_IN_CALLBACK_PATH;
const billingReturn = returningFromGoogle
  ? sessionStorage.getItem(googleReturnKey) === "yes"
  : window.location.pathname + window.location.hash === BILLING_SIGN_IN_PATH;
if (returningFromGoogle) sessionStorage.removeItem(googleReturnKey);

/** Mirrors the account's theme before the workspace opens, so its first paint matches in a fresh browser. */
async function mirrorAccountTheme() {
  try {
    applyThemePreference((await createWorkspaceAccountClient().account.preferences.get({})).theme);
  } catch {
    // The workspace reads the theme again once it opens, so sign-in goes on without it.
    reportFallback("The workspace opens in the default theme: the account's theme is unavailable.");
  }
}

/** Hands the verified browser session to the workspace server, which sets the host cookie. */
export async function startWorkspaceSession(sessionToken: string): Promise<SessionHandoff> {
  const session = await safeFetch(new URL(SIGN_IN_SESSION_PATH, window.location.origin).href, {
    method: "POST",
    headers: { authorization: `Bearer ${sessionToken}` },
    empty: true,
    maxAttempts: 1,
    deadlineMs: __SIGN_IN_HANDOFF_DEADLINE_MS__,
  });
  if (session.isErr()) return session.error.code === "RATE_LIMITED" ? "rate-limited" : "unavailable";
  await mirrorAccountTheme();
  window.location.assign(billingReturn ? APP_ROUTES.billing : APP_ROUTES.workspace);
  return "navigating";
}

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Sign-in root element is missing.");
const root = createRoot(rootElement);
const callbackUrl = new URL(GOOGLE_SIGN_IN_CALLBACK_PATH, window.location.origin).href;
const { email, google, signUp, acceptInvitation } = createClerkSignIn(__CLERK_PUBLISHABLE_KEY__, callbackUrl, {
  deadlineMs: __SIGN_IN_CLERK_DEADLINE_MS__,
});

type Returned = { problem?: SignInProblem; secondFactor?: SecondFactorChallenge };

function startGoogle() {
  if (billingReturn) sessionStorage.setItem(googleReturnKey, "yes");
  else sessionStorage.removeItem(googleReturnKey);
  return google.start();
}

function SignInPage({ problem, secondFactor }: Returned) {
  const { pending, content, screen } = useRuntimeShell();
  const copy = content.signIn;
  return (
    <WorkspaceScreen heading={copy.heading} signedOut {...screen}>
      {/* A sign-in method shows only once the published features say whether it is on. */}
      {pending && <output>{copy.loadingMethods}</output>}
      {!pending && (
        <>
          <p>{signInIntro(copy, screen.features)}</p>
          <SignInForm
            challenge={email}
            copy={copy}
            methods={screen.features}
            startGoogle={startGoogle}
            {...(problem === undefined ? {} : { initialProblem: problem })}
            {...(secondFactor === undefined ? {} : { secondFactor })}
            onSignedIn={startWorkspaceSession}
          />
          <p className="mt-6">{copy.recoveryNotice}</p>
        </>
      )}
    </WorkspaceScreen>
  );
}

function acceptSignUpInvitation(ticket: string) {
  // Drop the ticket and any unrelated parameters before the provider SDK loads.
  window.history.replaceState(null, "", APP_ROUTES.signUp);
  return acceptInvitation(ticket);
}

function SignUpPage({ ticket }: { ticket: string | null }) {
  const { pending, content, screen } = useRuntimeShell();
  const copy = content.signIn;
  return (
    <WorkspaceScreen heading={copy.signUpHeading} signedOut {...screen}>
      {pending && <output>{copy.loadingMethods}</output>}
      {!pending && (
        <>
          {ticket ? (
            <SignUpInvitation
              accept={acceptSignUpInvitation}
              copy={copy}
              onSignedIn={startWorkspaceSession}
              ticket={ticket}
            />
          ) : (
            <>
              <p>{copy.signUpIntro}</p>
              {!screen.features.emailCodeSignIn && screen.features.googleSignIn && <p>{copy.termsNotice}</p>}
              <SignInForm
                challenge={signUp}
                copy={copy}
                methods={screen.features}
                notice={copy.termsNotice}
                startGoogle={startGoogle}
                onSignedIn={startWorkspaceSession}
              />
            </>
          )}
          <p className="mt-6">
            <a className="rounded-sm text-link hover:text-link-hover hover:underline" href={APP_ROUTES.signIn}>
              {copy.signInLinkLabel}
            </a>
          </p>
        </>
      )}
    </WorkspaceScreen>
  );
}

function CompletingGoogleSignIn() {
  const { content, screen } = useRuntimeShell();
  return (
    <WorkspaceScreen heading={content.signIn.heading} signedOut {...screen}>
      <output>{content.signIn.completingGoogle}</output>
    </WorkspaceScreen>
  );
}

function renderPage(page: ReactNode) {
  root.render(
    <StrictMode>
      <WorkspacePalette />
      {page}
    </StrictMode>,
  );
}

async function finishGoogleSignIn() {
  renderPage(<CompletingGoogleSignIn />);
  const result = await google.complete();
  const handoff = result.kind === "signed-in" ? await startWorkspaceSession(result.sessionToken) : undefined;
  if (handoff === "navigating") return;
  window.history.replaceState(null, "", billingReturn ? BILLING_SIGN_IN_PATH : APP_ROUTES.signIn);
  let returned: Returned;
  if (result.kind === "second-factor") returned = { secondFactor: result.secondFactor };
  else returned = { problem: result.kind === "signed-in" ? (handoff ?? "unavailable") : result.kind };
  renderPage(<SignInPage {...returned} />);
}

if (returningFromGoogle) void finishGoogleSignIn();
else if (window.location.pathname === APP_ROUTES.signUp) {
  const ticket = new URLSearchParams(window.location.search).get("__clerk_ticket");
  renderPage(<SignUpPage ticket={ticket} />);
} else renderPage(<SignInPage />);
