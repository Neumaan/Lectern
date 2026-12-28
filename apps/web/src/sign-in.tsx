import { createClerkSignIn } from "@acme/auth-browser";
import type { GoogleSignInProblem, SecondFactorChallenge } from "@acme/auth-browser";
import { APP_ROUTES, GOOGLE_SIGN_IN_CALLBACK_PATH, SIGN_IN_SESSION_PATH, signInIntro } from "@acme/config";
import { safeFetch } from "@acme/http";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { SignInForm } from "./sign-in-form.tsx";
import { SignUpInvitation } from "./sign-up-invitation.tsx";
import { useRuntimeShell, WorkspaceScreen } from "./workspace-screen.tsx";
import "./styles.css";

declare const __CLERK_PUBLISHABLE_KEY__: string;
/** `limitsFor("workspaceAccess").handoffDeadlineMs` of the deployment, passed in by the build. */
declare const __SIGN_IN_HANDOFF_DEADLINE_MS__: number;
/** `limitsFor("workspaceAccess").clerkRequestDeadlineMs` of the deployment, passed in by the build. */
declare const __SIGN_IN_CLERK_DEADLINE_MS__: number;

/** Hands the verified browser session to the workspace server, which sets the host cookie. */
export async function startWorkspaceSession(sessionToken: string) {
  const session = await safeFetch(new URL(SIGN_IN_SESSION_PATH, window.location.origin).href, {
    method: "POST",
    headers: { authorization: `Bearer ${sessionToken}` },
    empty: true,
    maxAttempts: 1,
    deadlineMs: __SIGN_IN_HANDOFF_DEADLINE_MS__,
  });
  if (session.isErr()) return false;
  window.location.assign(APP_ROUTES.workspace);
  return true;
}

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Sign-in root element is missing.");
const root = createRoot(rootElement);
const callbackUrl = new URL(GOOGLE_SIGN_IN_CALLBACK_PATH, window.location.origin).href;
const { email, google, signUp, acceptInvitation } = createClerkSignIn(__CLERK_PUBLISHABLE_KEY__, callbackUrl, {
  deadlineMs: __SIGN_IN_CLERK_DEADLINE_MS__,
});

type Returned = { problem?: GoogleSignInProblem; secondFactor?: SecondFactorChallenge };

function SignInPage({ problem, secondFactor }: Returned) {
  const { pending, content, screen } = useRuntimeShell();
  const copy = content.signIn;
  return (
    <WorkspaceScreen heading={copy.heading} {...screen}>
      {/* A sign-in method shows only once the published features say whether it is on. */}
      {pending && <output>{copy.loadingMethods}</output>}
      {!pending && (
        <>
          <p>{signInIntro(copy, screen.features)}</p>
          <SignInForm
            challenge={email}
            copy={copy}
            methods={screen.features}
            startGoogle={() => google.start()}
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
    <WorkspaceScreen heading={copy.signUpHeading} {...screen}>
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
                startGoogle={() => google.start()}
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
    <WorkspaceScreen heading={content.signIn.heading} {...screen}>
      <output>{content.signIn.completingGoogle}</output>
    </WorkspaceScreen>
  );
}

function renderSignIn(returned: Returned = {}) {
  root.render(
    <StrictMode>
      <SignInPage {...returned} />
    </StrictMode>,
  );
}

async function finishGoogleSignIn() {
  root.render(<CompletingGoogleSignIn />);
  const result = await google.complete();
  if (result.kind === "signed-in" && (await startWorkspaceSession(result.sessionToken))) return;
  window.history.replaceState(null, "", APP_ROUTES.signIn);
  if (result.kind === "second-factor") renderSignIn({ secondFactor: result.secondFactor });
  else renderSignIn({ problem: result.kind === "signed-in" ? "unavailable" : result.kind });
}

if (window.location.pathname === GOOGLE_SIGN_IN_CALLBACK_PATH) void finishGoogleSignIn();
else if (window.location.pathname === APP_ROUTES.signUp) {
  const ticket = new URLSearchParams(window.location.search).get("__clerk_ticket");
  root.render(
    <StrictMode>
      <SignUpPage ticket={ticket} />
    </StrictMode>,
  );
} else renderSignIn();
