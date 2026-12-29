import { authenticatorCodeLength } from "@acme/auth-browser";
import { APP_ROUTES, formatCopy, type PublicContent, type PublicCopy } from "@acme/config";
import { Alert, Button, buttonVariants, Input, Label } from "@acme/ui";
import { useState, type SubmitEvent } from "react";
import { RateLimitNotice, ReferenceLine, SessionExpired } from "./workspace-recovery.tsx";

type ReverificationOutcome =
  | { readonly kind: "verified" }
  | { readonly kind: "incorrect" }
  | { readonly kind: "rate-limited" }
  | { readonly kind: "unavailable" };

export type ReverifySecondFactor = (code: string) => Promise<ReverificationOutcome>;

export type Feedback =
  | {
      readonly variant: "success" | "warning" | "destructive";
      readonly title: string;
      readonly body?: string;
      readonly requestId?: string;
    }
  | { readonly variant: "conflict"; readonly requestId?: string }
  | { readonly variant: "rate-limited"; readonly requestId?: string; readonly retry: () => Promise<void> }
  | { readonly variant: "signed-out" };

export type PendingReverification = {
  readonly requestId?: string;
  readonly retry: () => Promise<void>;
};

const totpPattern = `[0-9]{${authenticatorCodeLength}}`;

function ReverifyButtons({
  copy,
  signIn,
  disabled,
  submitting,
  onCancel,
}: {
  copy: PublicCopy;
  signIn: PublicContent["signIn"];
  disabled: boolean;
  submitting: boolean;
  onCancel: (() => void) | undefined;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button disabled={disabled} type="submit">
        {submitting ? signIn.verifyingLabel : signIn.verifyLabel}
      </Button>
      {onCancel !== undefined && (
        <Button disabled={disabled} onClick={onCancel} type="button" variant="outline">
          {copy.staffConsoleCancelAction}
        </Button>
      )}
    </div>
  );
}

function ReverifyCodeInput(props: {
  label: string;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <>
      <Label htmlFor="staff-reverify-code">{props.label}</Label>
      <Input
        autoComplete="one-time-code"
        disabled={props.disabled}
        id="staff-reverify-code"
        inputMode="numeric"
        maxLength={authenticatorCodeLength}
        name="code"
        onChange={(event) => props.onChange(event.target.value)}
        pattern={totpPattern}
        required
        value={props.value}
      />
    </>
  );
}

type ReverifyFormProps = {
  content: PublicContent;
  busy: boolean;
  onReverify: ReverifySecondFactor;
  onRetry: () => void;
  onCancel: (() => void) | undefined;
};

function reverifyProblemMessage(
  { copy, signIn }: PublicContent,
  problem: Exclude<ReverificationOutcome["kind"], "verified">,
): string {
  if (problem === "incorrect") return signIn.authenticatorIncorrectBody;
  return problem === "rate-limited" ? copy.rateLimitedBody : signIn.unavailableBody;
}

function ReverifyForm(props: ReverifyFormProps) {
  const { copy, signIn } = props.content;
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [problem, setProblem] = useState<Exclude<ReverificationOutcome["kind"], "verified">>();
  const disabled = props.busy || submitting;
  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setProblem(undefined);
    const outcome = await props.onReverify(code.trim());
    setSubmitting(false);
    if (outcome.kind === "verified") {
      setCode("");
      return props.onRetry();
    }
    setProblem(outcome.kind);
  };
  return (
    <form aria-busy={disabled} className="mt-4 grid max-w-sm gap-3" onSubmit={(e) => void submit(e)}>
      {problem !== undefined && (
        <p className="text-sm font-medium text-destructive">{reverifyProblemMessage(props.content, problem)}</p>
      )}
      <p className="text-sm">{formatCopy(signIn.authenticatorPrompt, { codeLength: authenticatorCodeLength })}</p>
      <ReverifyCodeInput
        disabled={disabled}
        label={signIn.authenticatorCodeLabel}
        onChange={setCode}
        value={code}
      />
      <ReverifyButtons
        copy={copy}
        disabled={disabled}
        onCancel={props.onCancel}
        signIn={signIn}
        submitting={submitting}
      />
    </form>
  );
}

function ReverifyFallbackActions(props: {
  copy: PublicCopy;
  busy: boolean;
  onRetry: () => void;
  onCancel: (() => void) | undefined;
}) {
  return (
    <div className="mt-4 flex flex-wrap gap-2">
      <a className={buttonVariants()} href={APP_ROUTES.signIn}>
        {props.copy.signInAgainLabel}
      </a>
      <Button disabled={props.busy} onClick={props.onRetry} type="button" variant="outline">
        {props.copy.retryLabel}
      </Button>
      {props.onCancel !== undefined && (
        <Button disabled={props.busy} onClick={props.onCancel} type="button" variant="outline">
          {props.copy.staffConsoleCancelAction}
        </Button>
      )}
    </div>
  );
}

export function ReverificationPrompt(props: {
  content: PublicContent;
  busy: boolean;
  requestId: string | undefined;
  /** What the code unlocks, in published copy. */
  body: string;
  onReverify: ReverifySecondFactor | undefined;
  onRetry: () => void;
  /** Dismisses the prompt. Absent when the page has nothing else to show. */
  onCancel?: () => void;
}) {
  const { copy } = props.content;
  return (
    <Alert className="mt-4" title={copy.staffConsoleReverificationHeading} variant="warning">
      <p>{props.body}</p>
      <ReferenceLine copy={copy} requestId={props.requestId} />
      {props.onReverify === undefined ? (
        <ReverifyFallbackActions busy={props.busy} copy={copy} onCancel={props.onCancel} onRetry={props.onRetry} />
      ) : (
        <ReverifyForm
          busy={props.busy}
          content={props.content}
          onCancel={props.onCancel}
          onReverify={props.onReverify}
          onRetry={props.onRetry}
        />
      )}
    </Alert>
  );
}

export function ActionFeedbackAlert({
  copy,
  feedback,
  onReloadAfterConflict,
}: {
  copy: PublicCopy;
  feedback: Feedback | undefined;
  onReloadAfterConflict: () => void;
}) {
  if (feedback === undefined) return null;
  if (feedback.variant === "signed-out") return <SessionExpired copy={copy} />;
  if (feedback.variant === "rate-limited") {
    return <RateLimitNotice copy={copy} onRetry={() => void feedback.retry()} requestId={feedback.requestId} />;
  }
  if (feedback.variant === "conflict") {
    return (
      <Alert title={copy.staffConsoleConflictHeading} variant="warning">
        <p>{copy.staffConsoleConflictBody}</p>
        <ReferenceLine copy={copy} requestId={feedback.requestId} />
        <Button className="mt-3" onClick={onReloadAfterConflict} type="button">
          {copy.staffConsoleReloadHistoryAction}
        </Button>
      </Alert>
    );
  }
  return (
    <Alert title={feedback.title} variant={feedback.variant}>
      {feedback.body !== undefined && <p>{feedback.body}</p>}
      <ReferenceLine copy={copy} requestId={feedback.requestId} />
    </Alert>
  );
}
