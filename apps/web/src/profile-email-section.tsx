import type { AccountProfileLinkedMethod } from "@acme/api-contract";
import { SIGN_OUT_PATH, type PublicCopy } from "@acme/config";
import { Alert, Button, Card, CardContent, CardHeader, CardTitle } from "@acme/ui";
import { useMutation } from "@tanstack/react-query";
import { useState, type SubmitEvent } from "react";
import { StartEmailForm, VerifyEmailForm, type EmailError } from "./profile-email-forms.tsx";
import { readServiceError } from "./rpc-errors.ts";
import { workspaceClient } from "./workspace-client.ts";

export type AccountProfile = {
  displayName: string;
  displayNameMaxLength: number;
  email: string | null;
  avatarUrl: string | null;
  linkedMethods: AccountProfileLinkedMethod[];
};

type EmailChangeStep =
  | { kind: "idle" }
  | { kind: "awaiting-code"; email: string }
  | { kind: "reauth-required" }
  | { kind: "updated" };

function ReauthNotice({ copy }: { copy: PublicCopy }) {
  return (
    <div className="grid gap-3">
      <Alert title={copy.emailChangeReauthHeading} variant="destructive">
        {copy.emailChangeReauthBody}
      </Alert>
      <form action={SIGN_OUT_PATH} method="post">
        <Button type="submit">{copy.signInAgainLabel}</Button>
      </form>
    </div>
  );
}

type EmailStepViewProps = {
  copy: PublicCopy;
  step: EmailChangeStep;
  busy: boolean;
  draftEmail: string;
  draftCode: string;
  failure: EmailError | null;
  startPending: boolean;
  verifyPending: boolean;
  onEmailChange: (value: string) => void;
  onCodeChange: (value: string) => void;
  onCancel: () => void;
  onStartSubmit: (event: SubmitEvent<HTMLFormElement>) => void;
  onVerifySubmit: (event: SubmitEvent<HTMLFormElement>) => void;
};

function EmailStepView(props: EmailStepViewProps) {
  if (props.step.kind === "reauth-required") return <ReauthNotice copy={props.copy} />;
  if (props.step.kind === "awaiting-code") {
    return (
      <VerifyEmailForm
        busy={props.busy}
        copy={props.copy}
        draftCode={props.draftCode}
        email={props.step.email}
        failure={props.failure}
        onCancel={props.onCancel}
        onCodeChange={props.onCodeChange}
        onSubmit={props.onVerifySubmit}
        pending={props.verifyPending}
      />
    );
  }
  return (
    <StartEmailForm
      busy={props.busy}
      copy={props.copy}
      draftEmail={props.draftEmail}
      failure={props.failure}
      onEmailChange={props.onEmailChange}
      onSubmit={props.onStartSubmit}
      pending={props.startPending}
    />
  );
}

type EmailSectionProps = {
  copy: PublicCopy;
  onStart: (email: string) => Promise<{ status: "verification-sent"; email: string }>;
  onVerify: (email: string, code: string) => Promise<AccountProfile>;
};

function emailChangeError(copy: PublicCopy, error: unknown, field: "email" | "code") {
  return readServiceError(
    error,
    field,
    { incorrect: copy.emailChangeCodeIncorrectMessage, expired: copy.emailChangeCodeExpiredMessage },
    copy.emailChangeErrorMessage,
  );
}

function useEmailSectionController({ copy, onStart, onVerify }: EmailSectionProps) {
  const [step, setStep] = useState<EmailChangeStep>({ kind: "idle" });
  const [draftEmail, setDraftEmail] = useState("");
  const [draftCode, setDraftCode] = useState("");
  const [failure, setFailure] = useState<EmailError | null>(null);
  const handleError = (error: unknown, field: "email" | "code", retry: () => void) => {
    const mapped = emailChangeError(copy, error, field);
    if (mapped.reauthRequired) {
      setFailure(null);
      return setStep({ kind: "reauth-required" });
    }
    setFailure({ kind: "request", error, message: mapped.message, retry });
  };
  const start = useMutation(
    {
      mutationFn: onStart,
      onSuccess: (r) => {
        setFailure(null);
        setDraftCode("");
        setStep({ kind: "awaiting-code", email: r.email });
      },
      onError: (error, email) => handleError(error, "email", () => start.mutate(email)),
    },
    workspaceClient.queryClient,
  );
  const verify = useMutation(
    {
      mutationFn: ({ email, code }: { email: string; code: string }) => onVerify(email, code),
      onSuccess: () => {
        setFailure(null);
        setDraftEmail("");
        setDraftCode("");
        setStep({ kind: "updated" });
      },
      onError: (error, vars) => handleError(error, "code", () => verify.mutate(vars)),
    },
    workspaceClient.queryClient,
  );
  return { step, setStep, draftEmail, setDraftEmail, draftCode, setDraftCode, failure, setFailure, start, verify };
}

function makeEmailSubmitters(copy: PublicCopy, c: ReturnType<typeof useEmailSectionController>) {
  const busy = c.start.isPending || c.verify.isPending;
  const submitStart = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const trimmed = c.draftEmail.trim();
    if (!trimmed.includes("@"))
      return c.setFailure({ kind: "validation", message: copy.emailChangeInvalidEmailMessage });
    c.setFailure(null);
    c.start.mutate(trimmed);
  };
  const submitVerify = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || c.step.kind !== "awaiting-code") return;
    const code = c.draftCode.trim();
    if (code.length === 0)
      return c.setFailure({ kind: "validation", message: copy.emailChangeInvalidCodeMessage });
    c.setFailure(null);
    c.verify.mutate({ email: c.step.email, code });
  };
  return { busy, submitStart, submitVerify };
}

function emailDraftActions(c: ReturnType<typeof useEmailSectionController>) {
  const reset = () => {
    c.setFailure(null);
    c.setDraftCode("");
    c.setStep({ kind: "idle" });
  };
  const onCode = (v: string) => {
    c.setDraftCode(v);
    c.setFailure(null);
  };
  const onEmail = (v: string) => {
    c.setDraftEmail(v);
    c.setFailure(null);
    if (c.step.kind === "updated") c.setStep({ kind: "idle" });
  };
  return { reset, onCode, onEmail };
}

function EmailSectionContent({
  copy,
  controller: c,
}: {
  copy: PublicCopy;
  controller: ReturnType<typeof useEmailSectionController>;
}) {
  const { busy, submitStart, submitVerify } = makeEmailSubmitters(copy, c);
  const { reset, onCode, onEmail } = emailDraftActions(c);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.changeEmailHeading}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4 text-sm">
        <p className="text-muted-foreground">{copy.changeEmailDescription}</p>
        {c.step.kind === "updated" && <Alert title={copy.emailChangeSuccessMessage} variant="success" />}
        <EmailStepView
          busy={busy}
          copy={copy}
          draftCode={c.draftCode}
          draftEmail={c.draftEmail}
          failure={c.failure}
          onCancel={reset}
          onCodeChange={onCode}
          onEmailChange={onEmail}
          onStartSubmit={submitStart}
          onVerifySubmit={submitVerify}
          startPending={c.start.isPending}
          step={c.step}
          verifyPending={c.verify.isPending}
        />
      </CardContent>
    </Card>
  );
}

export function ChangeEmailSection(props: EmailSectionProps) {
  const controller = useEmailSectionController(props);
  return <EmailSectionContent controller={controller} copy={props.copy} />;
}
