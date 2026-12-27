import { createClerkSignIn, type GoogleSignInProblem } from "@acme/auth-browser";
import { APP_ROUTES, GOOGLE_SIGN_IN_CALLBACK_PATH, SIGN_IN_SESSION_PATH, signInIntro } from "@acme/config";
import { safeFetch } from "@acme/http";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { SignInForm } from "./sign-in-form.tsx";
import { useRuntimeShell, WorkspaceScreen } from "./workspace-screen.tsx";
import "./styles.css";

declare const __CLERK_PUBLISHABLE_KEY__: string;
/** `limitsFor("workspaceAccess").handoffDeadlineMs` of the deployment, passed in by the build. */
declare const __SIGN_IN_HANDOFF_DEADLINE_MS__: number;
/** `limitsFor("workspaceAccess").clerkRequestDeadlineMs` of the deployment, passed in by the build. */
declare const __SIGN_IN_CLERK_DEADLINE_MS__: number;
/** `limitsFor("workspaceAccess").shellDeadlineMs` of the deployment, passed in by the build. */
declare const __SIGN_IN_SHELL_DEADLINE_MS__: number;

/** Past the deadline the page offers the default sign-in methods, and reports that it did. */
const shellOptions = {
  deadlineMs: __SIGN_IN_SHELL_DEADLINE_MS__,
  onFallback: (message: string) => reportError(new Error(message)),
};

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
const { email, google } = createClerkSignIn(__CLERK_PUBLISHABLE_KEY__, callbackUrl, {
  deadlineMs: __SIGN_IN_CLERK_DEADLINE_MS__,
});

function SignInPage({ problem }: { problem: GoogleSignInProblem | undefined }) {
  const { pending, content, screen } = useRuntimeShell(shellOptions);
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
            onSignedIn={startWorkspaceSession}
          />
        </>
      )}
    </WorkspaceScreen>
  );
}

function CompletingGoogleSignIn() {
  const { content, screen } = useRuntimeShell(shellOptions);
  return (
    <WorkspaceScreen heading={content.signIn.heading} {...screen}>
      <output>{content.signIn.completingGoogle}</output>
    </WorkspaceScreen>
  );
}

function renderSignIn(problem?: GoogleSignInProblem) {
  root.render(
    <StrictMode>
      <SignInPage problem={problem} />
    </StrictMode>,
  );
}

async function finishGoogleSignIn() {
  root.render(<CompletingGoogleSignIn />);
  const result = await google.complete();
  if (result.kind === "signed-in" && (await startWorkspaceSession(result.sessionToken))) return;
  window.history.replaceState(null, "", APP_ROUTES.signIn);
  renderSignIn(result.kind === "signed-in" ? "unavailable" : result.kind);
}

if (window.location.pathname === GOOGLE_SIGN_IN_CALLBACK_PATH) void finishGoogleSignIn();
else renderSignIn();
