import type { AcceptInvitation } from "@acme/auth-browser";
import { signInProblemCopy, type SignInCopy } from "@acme/config";
import { Alert, Button } from "@acme/ui";
import { useRef, useState } from "react";

type Props = {
  accept: AcceptInvitation;
  copy: SignInCopy;
  onSignedIn: (sessionToken: string) => Promise<boolean>;
  ticket: string;
};

export function SignUpInvitation({ accept, copy, onSignedIn, ticket }: Props) {
  const inFlight = useRef(false);
  const [status, setStatus] = useState<"pending" | "invitation-refused" | "unavailable">();
  const pending = status === "pending";
  const feedback = status === undefined || status === "pending" ? undefined : signInProblemCopy(copy, status);

  async function submit() {
    if (inFlight.current) return;
    inFlight.current = true;
    setStatus("pending");
    const result = await accept(ticket);
    if (result.kind === "signed-in" && (await onSignedIn(result.sessionToken))) return;
    setStatus(result.kind === "signed-in" ? "unavailable" : result.kind);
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
