import { APP_ROUTES, SIGN_OUT_EVERYWHERE_PATH } from "@acme/config";
import { safeFetch } from "@acme/http";
import { Alert, Button, buttonVariants, cn } from "@acme/ui";
import { createLazyRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useRuntimeShell, WorkspaceScreen } from "./workspace-screen.tsx";

declare const __SIGN_IN_HANDOFF_DEADLINE_MS__: number;

export const securityPage = createLazyRoute(APP_ROUTES.security)({ component: SecurityPage });

type SignOutState = "idle" | "pending" | "signed-out" | "failed";

export function SecurityPage() {
  const { content, screen } = useRuntimeShell();
  const { copy } = content;
  const [state, setState] = useState<SignOutState>("idle");
  const pendingRef = useRef(false);

  const handleSignOutEverywhere = async () => {
    if (pendingRef.current || state === "signed-out") return;
    pendingRef.current = true;
    setState("pending");
    try {
      const result = await safeFetch(new URL(SIGN_OUT_EVERYWHERE_PATH, window.location.origin).href, {
        method: "POST",
        empty: true,
        maxAttempts: 1,
        deadlineMs: __SIGN_IN_HANDOFF_DEADLINE_MS__,
      });
      setState(result.isOk() ? "signed-out" : "failed");
    } finally {
      pendingRef.current = false;
    }
  };

  return (
    <WorkspaceScreen {...screen} heading={copy.securityHeading}>
      <p>{copy.securityIntro}</p>
      <div className="mt-6 grid max-w-md gap-4">
        {state === "signed-out" && (
          <>
            <Alert title={copy.signOutEverywhereSuccessMessage} variant="success" />
            <div>
              <a className={cn(buttonVariants())} href={APP_ROUTES.signIn}>
                {copy.signInAgainLabel}
              </a>
            </div>
          </>
        )}
        {state === "failed" && <Alert title={copy.signOutEverywhereErrorMessage} variant="destructive" />}
        {state !== "signed-out" && (
          <div>
            <Button
              aria-busy={state === "pending"}
              disabled={state === "pending"}
              onClick={() => {
                void handleSignOutEverywhere();
              }}
              type="button"
              variant="destructive"
            >
              {state === "pending" ? copy.signingOutEverywhereLabel : copy.signOutEverywhereLabel}
            </Button>
          </div>
        )}
      </div>
    </WorkspaceScreen>
  );
}
