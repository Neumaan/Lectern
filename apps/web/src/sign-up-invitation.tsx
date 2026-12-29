import type { AcceptInvitation } from "@acme/auth-browser";
import { signInProblemCopy, type SignInCopy, type SignInProblem } from "@acme/config";
import { Alert, Button } from "@acme/ui";
import { useRef, useState } from "react";
import type { SessionHandoff } from "./sign-in-steps.tsx";

type Props = {
  accept: AcceptInvitation;
  copy: SignInCopy;
  onSignedIn: (sessionToken: string) => Promise<SessionHandoff>;
  ticket: string;
};

export function SignUpInvitation({ accept, copy, onSignedIn, ticket }: Props) {
  const inFlight = useRef(false);
  const [status, setStatus] = useState<"pending" | SignInProblem>();
  const pending = status === "pending";
  const feedback = status === undefined || status === "pending" ? undefined : signInProblemCopy(copy, status);

  async function submit() {
    if (inFlight.current) return;
    inFlight.current = true;
    setStatus("pending");
    const result = await accept(ticket);
    const outcome = result.kind === "signed-in" ? await onSignedIn(result.sessionToken) : result.kind;
    if (outcome === "navigating") return;
    setStatus(outcome);
    inFlight.current = false;
  }

  return (
    <div aria-busy={pending} className="mt-6 grid max-w-sm gap-3">
      {feedback && (
        <Alert title={feedback.title} variant="destructive">
          {feedback.body}
        </Alert>
      )}
      {status !== "invitation-refused" && (
        <>
          <p id="invitation-terms">{copy.termsNotice}</p>
          <Button
            aria-describedby="invitation-terms"
            disabled={pending}
            onClick={() => void submit()}
            type="button"
          >
            {pending ? copy.verifyingLabel : copy.acceptInvitationLabel}
          </Button>
        </>
      )}
    </div>
  );
}
