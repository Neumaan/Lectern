import type { SignInProblem } from "@acme/config";
import { useRef, useState } from "react";

export type Pending = "send" | "verify" | "resend" | "google";
type Outcome = SignInProblem | "navigating" | undefined;

/** Runs one sign-in request at a time and keeps the problem the last one ended with. */
export function useSignInRequests(initialProblem: SignInProblem | undefined) {
  const [pending, setPending] = useState<Pending>();
  const [feedback, setFeedback] = useState<{ request: Pending; problem: SignInProblem } | undefined>(
    initialProblem === undefined ? undefined : { request: "google", problem: initialProblem },
  );
  const [resent, setResent] = useState(false);
  const inFlight = useRef(false);
  const reset = () => {
    setFeedback(undefined);
    setResent(false);
  };

  async function run(kind: Pending, task: () => Promise<Outcome>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(kind);
    reset();
    let outcome: Outcome = "unavailable";
    try {
      outcome = await task();
    } finally {
      // Keep the form locked while the browser changes pages.
      if (outcome !== "navigating") {
        inFlight.current = false;
        setPending(undefined);
        setFeedback(outcome === undefined ? undefined : { request: kind, problem: outcome });
      }
    }
  }
  return {
    pending,
    problem: feedback?.problem,
    googleProblem: feedback?.request === "google",
    resent,
    setResent,
    run,
    reset,
  };
}

export type Requests = ReturnType<typeof useSignInRequests>;
