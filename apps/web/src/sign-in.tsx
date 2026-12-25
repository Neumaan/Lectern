import { createClerkSignIn, type GoogleSignInProblem } from "@acme/auth-browser";
import { APP_ROUTES, GOOGLE_SIGN_IN_CALLBACK_PATH } from "@acme/config";
import { safeFetch } from "@acme/http";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { SignInForm } from "./sign-in-form.tsx";
import { WorkspaceScreen } from "./workspace-screen.tsx";
import "./styles.css";

declare const __CLERK_PUBLISHABLE_KEY__: string;

/** Hands the verified browser session to the workspace server, which sets the host cookie. */
async function startWorkspaceSession(sessionToken: string) {
  const session = await safeFetch(new URL("/sign-in/session", window.location.origin).href, {
    method: "POST",
    headers: { authorization: `Bearer ${sessionToken}` },
    empty: true,
    maxAttempts: 1,
    deadlineMs: 5000,
  });
  if (session.isErr()) return false;
  window.location.assign(APP_ROUTES.workspace);
  return true;
}

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Sign-in root element is missing.");
const root = createRoot(rootElement);
const callbackUrl = new URL(GOOGLE_SIGN_IN_CALLBACK_PATH, window.location.origin).href;
const { email, google } = createClerkSignIn(__CLERK_PUBLISHABLE_KEY__, callbackUrl);

function renderSignIn(problem?: GoogleSignInProblem) {
  root.render(
    <StrictMode>
      <WorkspaceScreen heading="Sign in">
        <p>Approved testers can sign in with an email code or Google.</p>
        <SignInForm
          challenge={email}
          startGoogle={() => google.start()}
          {...(problem === undefined ? {} : { initialProblem: problem })}
          onSignedIn={startWorkspaceSession}
        />
      </WorkspaceScreen>
    </StrictMode>,
  );
}

async function finishGoogleSignIn() {
  root.render(
    <WorkspaceScreen heading="Sign in">
      <output>Completing Google sign-in…</output>
    </WorkspaceScreen>,
  );
  const result = await google.complete();
  if (result.kind === "signed-in" && (await startWorkspaceSession(result.sessionToken))) return;
  window.history.replaceState(null, "", "/sign-in");
  renderSignIn(result.kind === "signed-in" ? "unavailable" : result.kind);
}

if (window.location.pathname === GOOGLE_SIGN_IN_CALLBACK_PATH) void finishGoogleSignIn();
else renderSignIn();
