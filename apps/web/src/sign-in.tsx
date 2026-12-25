import { createClerkEmailChallenge } from "@acme/auth-browser";
import { APP_ROUTES } from "@acme/config";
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

const root = document.getElementById("root");
if (!root) throw new Error("Sign-in root element is missing.");
createRoot(root).render(
  <StrictMode>
    <WorkspaceScreen heading="Sign in">
      <p>Approved testers receive a one-time code by email.</p>
      <SignInForm
        challenge={createClerkEmailChallenge(__CLERK_PUBLISHABLE_KEY__)}
        onSignedIn={startWorkspaceSession}
      />
    </WorkspaceScreen>
  </StrictMode>,
);
