import { emailCodeLength as codeLength } from "@acme/auth-browser";
import type { EmailChallenge, GoogleSignIn, SecondFactorChallenge } from "@acme/auth-browser";
import { APP_ROUTES, formatCopy } from "@acme/config";
import type { PublicFeatures, SignInCopy, SignInProblem } from "@acme/config";
import { Alert, Button, Input, Label } from "@acme/ui";
import { useEffect, useRef, useState } from "react";
import type { RefObject, SubmitEvent } from "react";
import { useSignInRequests, type Pending, type Requests } from "./sign-in-requests.ts";
import { ProblemAlert, SecondFactorStep, textField, type SessionHandoff } from "./sign-in-steps.tsx";

type SignInMethods = Pick<PublicFeatures, "emailCodeSignIn" | "googleSignIn">;
type Step =
  | { name: "email" }
  | { name: "code"; email: string }
  | { name: "second-factor"; secondFactor: SecondFactorChallenge };

type FieldError = { "aria-describedby"?: string; "aria-invalid"?: boolean };

type StepProps = {
  copy: SignInCopy;
  busy: boolean;
  problem: SignInProblem | undefined;
  fieldError: FieldError;
  field: RefObject<HTMLInputElement | null>;
  onSubmit: (event: SubmitEvent<HTMLFormElement>) => void;
  /** Published copy the visitor reads before the email step continues, such as the terms notice. */
  notice?: string | undefined;
};

function EmailStep(props: StepProps & { sending: boolean }) {
  return (
    <form aria-busy={props.busy} className="mt-6 grid max-w-sm gap-3" onSubmit={props.onSubmit}>
      <ProblemAlert copy={props.copy} problem={props.problem} />
      {props.problem === "not-approved" && (
        <a className="rounded-sm text-link hover:text-link-hover hover:underline" href={APP_ROUTES.signUp}>
          {props.copy.signUpLinkLabel}
        </a>
      )}
      <Label htmlFor="sign-in-email">{props.copy.emailLabel}</Label>
      <Input
        autoComplete="email"
        disabled={props.busy}
        id="sign-in-email"
        name="email"
        ref={props.field}
        required
        type="email"
        {...props.fieldError}
      />
      {props.notice !== undefined && <p>{props.notice}</p>}
      <Button disabled={props.busy} type="submit">
        {props.sending ? props.copy.sendingCodeLabel : props.copy.sendCodeLabel}
      </Button>
    </form>
  );
}

type ActionProps = {
  copy: SignInCopy;
  pending: Pending | undefined;
  resendButton: RefObject<HTMLButtonElement | null>;
  handlers: ReturnType<typeof signInHandlers>;
};

function CodeActions({ copy, pending, resendButton, handlers }: ActionProps) {
  const busy = pending !== undefined;
  return (
    <div className="flex flex-wrap gap-3">
      <Button disabled={busy} onClick={handlers.resendCode} ref={resendButton} type="button" variant="outline">
        {pending === "resend" ? copy.resendingCodeLabel : copy.resendCodeLabel}
      </Button>
      <Button disabled={busy} onClick={handlers.changeEmail} type="button" variant="ghost">
        {copy.changeEmailLabel}
      </Button>
    </div>
  );
}

type CodeStepProps = StepProps & ActionProps & { email: string; resent: boolean };

function CodeStep(props: CodeStepProps) {
  const { copy } = props;
  return (
    <form aria-busy={props.busy} className="mt-6 grid max-w-sm gap-3" onSubmit={props.onSubmit}>
      <ProblemAlert copy={copy} problem={props.problem} />
      <p>{formatCopy(copy.codePrompt, { email: props.email, codeLength })}</p>
      {props.resent && (
        <Alert className="mb-2" title={copy.codeResentTitle} variant="info">
          {copy.codeResentBody}
        </Alert>
      )}
      <Label htmlFor="sign-in-code">{copy.codeLabel}</Label>
      <Input
        autoComplete="one-time-code"
        disabled={props.busy}
        id="sign-in-code"
        inputMode="numeric"
        maxLength={codeLength}
        name="code"
        pattern={`[0-9]{${codeLength}}`}
        ref={props.field}
        required
        {...props.fieldError}
      />
      <Button disabled={props.busy} type="submit">
        {props.pending === "verify" ? copy.verifyingLabel : copy.verifyLabel}
      </Button>
      <CodeActions
        copy={copy}
        handlers={props.handlers}
        pending={props.pending}
        resendButton={props.resendButton}
      />
    </form>
  );
}

function useSignInFocus(step: Step, { problem, pending, googleProblem }: Requests) {
  const email = useRef<HTMLInputElement>(null);
  const code = useRef<HTMLInputElement>(null);
  const resend = useRef<HTMLButtonElement>(null);
  const google = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (pending !== undefined) return;
    if (googleProblem) google.current?.focus();
    else if (problem === "expired") resend.current?.focus();
    else ((step.name === "email" ? email : code).current ?? google.current)?.focus();
  }, [step, problem, pending, googleProblem]);
  return { email, code, resend, google };
}

function GoogleAction(props: {
  copy: SignInCopy;
  start: GoogleSignIn["start"] | undefined;
  requests: Requests;
  button: RefObject<HTMLButtonElement | null>;
}) {
  const { start, requests, button } = props;
  if (!start) return null;
  return (
    <Button
      aria-describedby={requests.googleProblem ? "sign-in-problem" : undefined}
      className="mt-3"
      disabled={requests.pending !== undefined}
      ref={button}
      type="button"
      variant="outline"
      onClick={() => {
        void requests.run("google", async () => {
          const result = await start();
          return result === "redirecting" ? "navigating" : result;
        });
      }}
    >
      {requests.pending === "google" ? props.copy.googleOpeningLabel : props.copy.googleLabel}
    </Button>
  );
}

type SignInFormProps = {
  copy: SignInCopy;
  /** The sign-in methods the published features enable. Each hidden method is also off at the provider. */
  methods: SignInMethods;
  challenge: EmailChallenge;
  startGoogle?: GoogleSignIn["start"];
  /** A problem from a returning Google sign-in, shown at the Google button. */
  initialProblem?: SignInProblem;
  notice?: string;
  /** The second-factor step of a staff Google sign-in, shown in place of the email step. */
  secondFactor?: SecondFactorChallenge;
  onSignedIn: (sessionToken: string) => Promise<SessionHandoff>;
};

function problemField(requests: Requests): FieldError {
  if (requests.problem === undefined || requests.googleProblem) return {};
  return { "aria-describedby": "sign-in-problem", "aria-invalid": true };
}

export function SignInForm(props: SignInFormProps) {
  const { copy, methods, challenge, startGoogle, initialProblem, secondFactor } = props;
  const [step, setStep] = useState<Step>(
    secondFactor ? { name: "second-factor", secondFactor } : { name: "email" },
  );
  const requests = useSignInRequests(initialProblem);
  const focus = useSignInFocus(step, requests);
  const onSignedIn = async (sessionToken: string) => {
    const handoff = await props.onSignedIn(sessionToken);
    // The provider spent this code, so a retry starts over from the first step.
    if (handoff !== "navigating") setStep({ name: "email" });
    return handoff;
  };
  const handlers = signInHandlers({ challenge, onSignedIn, requests, setStep });
  const busy = requests.pending !== undefined;
  const fieldError = problemField(requests);
  const shared = { copy, busy, problem: requests.problem, fieldError, notice: props.notice };

  if (step.name === "second-factor") {
    const parts = { copy, fieldError, requests, onSignedIn, field: focus.code };
    return <SecondFactorStep {...parts} secondFactor={step.secondFactor} />;
  }
  if (step.name === "email") {
    const sending = requests.pending === "send";
    return (
      <>
        {methods.emailCodeSignIn ? (
          <EmailStep {...shared} field={focus.email} onSubmit={handlers.sendCode} sending={sending} />
        ) : (
          <ProblemAlert copy={copy} problem={requests.problem} />
        )}
        {methods.googleSignIn && (
          <GoogleAction {...{ copy, requests, start: startGoogle }} button={focus.google} />
        )}
      </>
    );
  }
  const code = { ...shared, email: step.email, pending: requests.pending, resent: requests.resent, handlers };
  return <CodeStep {...code} field={focus.code} onSubmit={handlers.verifyCode} resendButton={focus.resend} />;
}

type SignInContext = Pick<SignInFormProps, "challenge" | "onSignedIn"> & {
  requests: Requests;
  setStep: (step: Step) => void;
};

function signInHandlers({ challenge, onSignedIn, requests, setStep }: SignInContext) {
  return {
    sendCode: (event: SubmitEvent<HTMLFormElement>) => {
      event.preventDefault();
      const email = textField(event.currentTarget, "email");
      void requests.run("send", async () => {
        const delivery = await challenge.start(email);
        if (delivery !== "code-sent") return delivery;
        setStep({ name: "code", email });
        return undefined;
      });
    },
    verifyCode: (event: SubmitEvent<HTMLFormElement>) => {
      event.preventDefault();
      const code = textField(event.currentTarget, "code");
      void requests.run("verify", async () => {
        const result = await challenge.verify(code);
        if (result.kind === "second-factor") setStep({ name: "second-factor", secondFactor: result.secondFactor });
        if (result.kind !== "signed-in") return result.kind === "second-factor" ? undefined : result.kind;
        return onSignedIn(result.sessionToken);
      });
    },
    resendCode: () => {
      void requests.run("resend", async () => {
        const delivery = await challenge.resend();
        if (delivery !== "code-sent") return delivery;
        requests.setResent(true);
        return undefined;
      });
    },
    changeEmail: () => {
      requests.reset();
      setStep({ name: "email" });
    },
  };
}
