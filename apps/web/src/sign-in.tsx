import { createClerkSignIn, type GoogleSignInProblem } from "@acme/auth-browser";
import {
  APP_ROUTES,
  GOOGLE_SIGN_IN_CALLBACK_PATH,
  SIGN_IN_SESSION_PATH,
  defaultFeatures,
  defaultLocalization,
  defaultProductSettings,
  defaultPublicContent,
  signInIntro,
} from "@acme/config";
import { safeFetch } from "@acme/http";
import { useQueries } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { SignInForm } from "./sign-in-form.tsx";
import { workspaceClient } from "./workspace-client.ts";
import { WorkspaceScreen } from "./workspace-screen.tsx";
import "./styles.css";

declare const __CLERK_PUBLISHABLE_KEY__: string;
/** `limitsFor("workspaceAccess").handoffDeadlineMs` of the deployment, passed in by the build. */
declare const __SIGN_IN_HANDOFF_DEADLINE_MS__: number;
/** The deployment's `clerk.deadlineMs` provider setting, passed in by the build. */
declare const __CLERK_DEADLINE_MS__: number;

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

/** The published shell and sign-in policy, read from the same public content source as the workspace. */
function useSignInShell() {
  const { orpc, queryClient } = workspaceClient;
  const [settings, content, features, localization] = useQueries(
    {
      queries: [
        orpc.workspace.bootstrap.queryOptions(),
        orpc.workspace.content.queryOptions(),
        orpc.workspace.features.queryOptions(),
        orpc.workspace.localization.queryOptions(),
      ],
    },
    queryClient,
  );
  const published = content.data ?? defaultPublicContent;
  return {
    // A sign-in method shows only once the published features say whether it is on.
    ready: !content.isPending && !features.isPending,
    copy: published.signIn,
    screen: {
      appName: settings.data?.appName ?? defaultProductSettings.appName,
      navigation: published.navigation,
      features: features.data ?? defaultFeatures,
      localization: localization.data ?? defaultLocalization,
      titleTemplate: published.copy.titleTemplate,
    },
  };
}

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Sign-in root element is missing.");
const root = createRoot(rootElement);
const callbackUrl = new URL(GOOGLE_SIGN_IN_CALLBACK_PATH, window.location.origin).href;
const { email, google } = createClerkSignIn(__CLERK_PUBLISHABLE_KEY__, callbackUrl, __CLERK_DEADLINE_MS__);

function SignInPage({ problem }: { problem: GoogleSignInProblem | undefined }) {
  const { ready, copy, screen } = useSignInShell();
  return (
    <WorkspaceScreen heading={copy.heading} {...screen}>
      {ready && (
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
  const { copy, screen } = useSignInShell();
  return (
    <WorkspaceScreen heading={copy.heading} {...screen}>
      <output>{copy.completingGoogle}</output>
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
