import { authenticatorCodeLength as codeLength } from "@acme/auth-browser";
import type { SecondFactorChallenge, SecondFactorMethod } from "@acme/auth-browser";
import { formatCopy, signInProblemCopy } from "@acme/config";
import type { SignInCopy, SignInProblem } from "@acme/config";
import { Alert, Button, Input, Label } from "@acme/ui";
import { useEffect, useState } from "react";
import type { RefObject, SubmitEvent } from "react";

/** What came of handing the verified session to the workspace: the page is leaving, or the visitor must retry. */
export type SessionHandoff = "navigating" | "rate-limited" | "unavailable";

type SecondFactorStepProps = {
  copy: SignInCopy;
  secondFactor: SecondFactorChallenge;
  requests: {
    pending: string | undefined;
    problem: SignInProblem | undefined;
    run(kind: "verify", task: () => Promise<SignInProblem | "navigating" | undefined>): Promise<void>;
    reset(): void;
  };
  field: RefObject<HTMLInputElement | null>;
  fieldError: { "aria-describedby"?: string; "aria-invalid"?: boolean };
  onSignedIn: (sessionToken: string) => Promise<SessionHandoff>;
};

const incorrect = { authenticator: "authenticator-incorrect", "backup-code": "backup-code-incorrect" } as const;
const totpField = { inputMode: "numeric", maxLength: codeLength, pattern: `[0-9]{${codeLength}}` } as const;

export function ProblemAlert({ copy, problem }: { copy: SignInCopy; problem: SignInProblem | undefined }) {
  if (problem === undefined) return null;
  const { title, body } = signInProblemCopy(copy, problem);
  return (
    <div id="sign-in-problem">
      <Alert className="mb-4" title={title} variant="destructive">
        {body}
      </Alert>
    </div>
  );
}

export function textField(form: HTMLFormElement, name: string) {
  const value = new FormData(form).get(name);
  return typeof value === "string" ? value.trim() : "";
}

function verifyWith(props: SecondFactorStepProps, method: SecondFactorMethod) {
  return (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const code = textField(event.currentTarget, "code");
    void props.requests.run("verify", async () => {
      const result = await props.secondFactor.verify(method, code);
      if (result.kind !== "signed-in") return result.kind === "incorrect" ? incorrect[method] : "unavailable";
      return props.onSignedIn(result.sessionToken);
    });
  };
}

/** Asks a staff member for an authenticator-app code, or one of their backup codes, after the first factor. */
export function SecondFactorStep(props: SecondFactorStepProps) {
  const { copy, requests, field } = props;
  const [method, setMethod] = useState<SecondFactorMethod>("authenticator");
  const busy = requests.pending !== undefined;
  const backup = method === "backup-code";
  useEffect(() => field.current?.focus(), [method, field]);
  const verify = verifyWith(props, method);
  const switchMethod = () => {
    requests.reset();
    setMethod(backup ? "authenticator" : "backup-code");
  };
  return (
    <form aria-busy={busy} className="mt-6 grid max-w-sm gap-3" onSubmit={verify}>
      <ProblemAlert copy={copy} problem={requests.problem} />
      <p>{backup ? copy.backupCodePrompt : formatCopy(copy.authenticatorPrompt, { codeLength })}</p>
      <Label htmlFor="sign-in-second-factor">{backup ? copy.backupCodeLabel : copy.authenticatorCodeLabel}</Label>
      <Input
        autoComplete={backup ? "off" : "one-time-code"}
        disabled={busy}
        id="sign-in-second-factor"
        key={method}
        name="code"
        ref={field}
        required
        {...(backup ? {} : totpField)}
        {...props.fieldError}
      />
      <Button disabled={busy} type="submit">
        {requests.pending === "verify" ? copy.verifyingLabel : copy.verifyLabel}
      </Button>
      {props.secondFactor.backupCodes && (
        <Button disabled={busy} onClick={switchMethod} type="button" variant="outline">
          {backup ? copy.useAuthenticatorLabel : copy.useBackupCodeLabel}
        </Button>
      )}
    </form>
  );
}
