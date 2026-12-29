import { APP_ROUTES, SIGN_OUT_EVERYWHERE_PATH, type PublicCopy } from "@acme/config";
import { safeFetch } from "@acme/http";
import { Alert, Button, buttonVariants, cn } from "@acme/ui";
import { createLazyRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { RateLimitNotice, SessionExpired } from "./workspace-recovery.tsx";
import { useRuntimeShell, WorkspaceScreen } from "./workspace-screen.tsx";

declare const __SIGN_IN_HANDOFF_DEADLINE_MS__: number;

export const securityPage = createLazyRoute(APP_ROUTES.security)({ component: SecurityPage });

type SignOutState = "idle" | "pending" | "signed-out" | "expired" | "rate-limited" | "failed";

async function signOutEverywhere(): Promise<SignOutState> {
  const result = await safeFetch(new URL(SIGN_OUT_EVERYWHERE_PATH, window.location.origin).href, {
    method: "POST",
    empty: true,
    maxAttempts: 1,
    deadlineMs: __SIGN_IN_HANDOFF_DEADLINE_MS__,
  });
  if (result.isOk()) return "signed-out";
  if (result.error.code === "UPSTREAM_ERROR") {
    if (result.error.status === 401) return "expired";
    if (result.error.status === 429) return "rate-limited";
  }
  return "failed";
}

function SignOutEverywhereControl({
  copy,
  state,
  onTrigger,
}: {
  copy: PublicCopy;
  state: SignOutState;
  onTrigger: () => void;
}) {
  if (state === "expired") return <SessionExpired copy={copy} />;
  if (state === "rate-limited") return <RateLimitNotice copy={copy} onRetry={onTrigger} />;
  if (state === "signed-out") {
    return (
      <>
        <Alert title={copy.signOutEverywhereSuccessMessage} variant="success" />
        <div>
          <a className={cn(buttonVariants())} href={APP_ROUTES.signIn}>
            {copy.signInAgainLabel}
          </a>
        </div>
      </>
    );
  }
  return (
    <>
      {state === "failed" && <Alert title={copy.signOutEverywhereErrorMessage} variant="destructive" />}
      <div>
        <Button
          aria-busy={state === "pending"}
          disabled={state === "pending"}
          onClick={onTrigger}
          type="button"
          variant="destructive"
        >
          {state === "pending" ? copy.signingOutEverywhereLabel : copy.signOutEverywhereLabel}
        </Button>
      </div>
    </>
  );
}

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
      setState(await signOutEverywhere());
    } finally {
      pendingRef.current = false;
    }
  };

  return (
    <WorkspaceScreen {...screen} heading={copy.securityHeading}>
      <p>{copy.securityIntro}</p>
      <div className="mt-6 grid max-w-md gap-4">
        <SignOutEverywhereControl
          copy={copy}
          onTrigger={() => {
            void handleSignOutEverywhere();
          }}
          state={state}
        />
      </div>
    </WorkspaceScreen>
  );
}
