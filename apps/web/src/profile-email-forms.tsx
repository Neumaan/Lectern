import { formatCopy, type PublicCopy } from "@acme/config";
import { Alert, Button, Field, FieldLabel, Input } from "@acme/ui";
import type { SubmitEvent } from "react";
import { AccountErrorAlert } from "./workspace-recovery.tsx";

export type EmailError =
  | { kind: "validation"; message: string }
  | { kind: "request"; message: string; error: unknown; retry: () => void };

function EmailErrorBanner({ copy, failure }: { copy: PublicCopy; failure: EmailError | null }) {
  if (failure === null) return null;
  if (failure.kind === "validation") return <Alert title={failure.message} variant="destructive" />;
  return (
    <AccountErrorAlert
      copy={copy}
      error={failure.error}
      fallbackMessage={failure.message}
      onRetry={failure.retry}
    />
  );
}

export function StartEmailForm(props: {
  copy: PublicCopy;
  busy: boolean;
  pending: boolean;
  draftEmail: string;
  failure: EmailError | null;
  onEmailChange: (value: string) => void;
  onSubmit: (event: SubmitEvent<HTMLFormElement>) => void;
}) {
  return (
    <form aria-busy={props.busy} className="grid gap-4" noValidate onSubmit={props.onSubmit}>
      <EmailErrorBanner copy={props.copy} failure={props.failure} />
      <Field invalid={props.failure !== null}>
        <FieldLabel htmlFor="new-email-input">{props.copy.newEmailLabel}</FieldLabel>
        <Input
          autoComplete="email"
          disabled={props.busy}
          id="new-email-input"
          onChange={(e) => props.onEmailChange(e.target.value)}
          type="email"
          value={props.draftEmail}
        />
      </Field>
      <div>
        <Button disabled={props.busy} type="submit">
          {props.pending ? props.copy.sendingEmailChangeCodeLabel : props.copy.sendEmailChangeCodeLabel}
        </Button>
      </div>
    </form>
  );
}

export function VerifyEmailForm(props: {
  copy: PublicCopy;
  busy: boolean;
  pending: boolean;
  email: string;
  draftCode: string;
  failure: EmailError | null;
  onCodeChange: (value: string) => void;
  onCancel: () => void;
  onSubmit: (event: SubmitEvent<HTMLFormElement>) => void;
}) {
  return (
    <form aria-busy={props.busy} className="grid gap-4" onSubmit={props.onSubmit}>
      <EmailErrorBanner copy={props.copy} failure={props.failure} />
      <p className="text-foreground">{formatCopy(props.copy.emailChangeCodePrompt, { email: props.email })}</p>
      <Field invalid={props.failure !== null}>
        <FieldLabel htmlFor="email-change-code-input">{props.copy.emailChangeCodeLabel}</FieldLabel>
        <Input
          autoComplete="one-time-code"
          disabled={props.busy}
          id="email-change-code-input"
          inputMode="numeric"
          onChange={(e) => props.onCodeChange(e.target.value)}
          value={props.draftCode}
        />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button disabled={props.busy} type="submit">
          {props.pending ? props.copy.verifyingEmailChangeLabel : props.copy.verifyEmailChangeLabel}
        </Button>
        <Button disabled={props.busy} onClick={props.onCancel} type="button" variant="outline">
          {props.copy.cancelEmailChangeLabel}
        </Button>
      </div>
    </form>
  );
}
