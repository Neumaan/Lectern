import type { EmailChallenge, GoogleSignIn, GoogleSignInProblem } from "@acme/auth-browser";
import { Alert, Button, Input, Label } from "@acme/ui";
import { useEffect, useRef, useState } from "react";
import type { RefObject, SubmitEvent } from "react";

const problems = {
  "not-approved": {
    title: "This email can't sign in",
    body: "Only approved testers can sign in. Check the address or ask the owner for access.",
  },
  incorrect: { title: "That code is incorrect", body: "Check the code in your email and try again." },
  expired: { title: "That code has expired", body: "Send a new code to continue." },
  unavailable: { title: "Sign-in is unavailable", body: "Try again in a moment." },
  "google-not-approved": {
    title: "This Google account can't sign in",
    body: "Choose an approved Google account or ask the owner for access.",
  },
  cancelled: { title: "Google sign-in was cancelled", body: "Try again or use an email code." },
} as const;

type Problem = keyof typeof problems;
type Pending = "send" | "verify" | "resend" | "google";
type Step = { name: "email" } | { name: "code"; email: string };

function textField(form: HTMLFormElement, name: string) {
  const value = new FormData(form).get(name);
  return typeof value === "string" ? value.trim() : "";
}

function SignInProblem({ problem }: { problem: Problem | undefined }) {
  if (problem === undefined) return null;
  return (
    <div id="sign-in-problem">
      <Alert className="mb-4" title={problems[problem].title} variant="destructive">
        {problems[problem].body}
      </Alert>
    </div>
  );
}

type Outcome = Problem | "navigating" | undefined;
type FieldError = { "aria-describedby"?: string; "aria-invalid"?: boolean };

function useSignInRequests(initialProblem: Problem | undefined) {
  const [pending, setPending] = useState<Pending>();
  const [feedback, setFeedback] = useState<{ request: Pending; problem: Problem } | undefined>(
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

function EmailStep(props: {
  busy: boolean;
  sending: boolean;
  problem: Problem | undefined;
  fieldError: FieldError;
  field: RefObject<HTMLInputElement | null>;
  onSubmit: (event: SubmitEvent<HTMLFormElement>) => void;
}) {
  return (
    <form aria-busy={props.busy} className="mt-6 grid max-w-sm gap-3" onSubmit={props.onSubmit}>
      <SignInProblem problem={props.problem} />
      <Label htmlFor="sign-in-email">Email address</Label>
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
      <Button disabled={props.busy} type="submit">
        {props.sending ? "Sending code…" : "Send code"}
      </Button>
    </form>
  );
}

function CodeActions(props: {
  busy: boolean;
  resending: boolean;
  resendButton: RefObject<HTMLButtonElement | null>;
  onResend: () => void;
  onChangeEmail: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-3">
      <Button
        disabled={props.busy}
        onClick={props.onResend}
        ref={props.resendButton}
        type="button"
        variant="outline"
      >
        {props.resending ? "Sending…" : "Send a new code"}
      </Button>
      <Button disabled={props.busy} onClick={props.onChangeEmail} type="button" variant="ghost">
        Use a different email
      </Button>
    </div>
  );
}

type CodeStepProps = {
  email: string;
  busy: boolean;
  pending: Pending | undefined;
  problem: Problem | undefined;
  resent: boolean;
  fieldError: FieldError;
  field: RefObject<HTMLInputElement | null>;
  onSubmit: (event: SubmitEvent<HTMLFormElement>) => void;
  actions: Parameters<typeof CodeActions>[0];
};

function CodeStep(props: CodeStepProps) {
  return (
    <form aria-busy={props.busy} className="mt-6 grid max-w-sm gap-3" onSubmit={props.onSubmit}>
      <SignInProblem problem={props.problem} />
      <p>Enter the 6-digit code sent to {props.email}.</p>
      {props.resent && (
        <Alert className="mb-2" title="We sent a new code." variant="info">
          Codes expire after a few minutes.
        </Alert>
      )}
      <Label htmlFor="sign-in-code">Verification code</Label>
      <Input
        autoComplete="one-time-code"
        disabled={props.busy}
        id="sign-in-code"
        inputMode="numeric"
        maxLength={6}
        name="code"
        pattern="[0-9]{6}"
        ref={props.field}
        required
        {...props.fieldError}
      />
      <Button disabled={props.busy} type="submit">
        {props.pending === "verify" ? "Verifying…" : "Verify code"}
      </Button>
      <CodeActions {...props.actions} />
    </form>
  );
}

function useSignInFocus(step: Step, { problem, pending, googleProblem }: ReturnType<typeof useSignInRequests>) {
  const email = useRef<HTMLInputElement>(null);
  const code = useRef<HTMLInputElement>(null);
  const resend = useRef<HTMLButtonElement>(null);
  const google = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (pending !== undefined) return;
    if (googleProblem) google.current?.focus();
    else if (problem === "expired") resend.current?.focus();
    else (step.name === "code" ? code : email).current?.focus();
  }, [step, problem, pending, googleProblem]);
  return { email, code, resend, google };
}

function GoogleAction(props: {
  start: GoogleSignIn["start"] | undefined;
  requests: ReturnType<typeof useSignInRequests>;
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
      {requests.pending === "google" ? "Opening Google…" : "Continue with Google"}
    </Button>
  );
}

type SignInFormProps = {
  challenge: EmailChallenge;
  startGoogle?: GoogleSignIn["start"];
  initialProblem?: GoogleSignInProblem;
  onSignedIn: (sessionToken: string) => Promise<boolean>;
};

export function SignInForm({ challenge, startGoogle, initialProblem, onSignedIn }: SignInFormProps) {
  const [step, setStep] = useState<Step>({ name: "email" });
  const requests = useSignInRequests(initialProblem);
  const focus = useSignInFocus(step, requests);
  const handlers = signInHandlers({ challenge, onSignedIn, requests, setStep });
  const busy = requests.pending !== undefined;
  const fieldError: FieldError =
    requests.problem === undefined || requests.googleProblem
      ? {}
      : { "aria-describedby": "sign-in-problem", "aria-invalid": true };
  const shared = { busy, problem: requests.problem, fieldError };

  if (step.name === "email") {
    const sending = requests.pending === "send";
    return (
      <>
        <EmailStep {...shared} field={focus.email} onSubmit={handlers.sendCode} sending={sending} />
        <GoogleAction start={startGoogle} requests={requests} button={focus.google} />
      </>
    );
  }
  const actions = {
    busy,
    resending: requests.pending === "resend",
    resendButton: focus.resend,
    onResend: handlers.resendCode,
    onChangeEmail: handlers.changeEmail,
  };
  const codeProps = { ...shared, email: step.email, pending: requests.pending, resent: requests.resent };
  return <CodeStep {...codeProps} actions={actions} field={focus.code} onSubmit={handlers.verifyCode} />;
}

type SignInContext = Pick<SignInFormProps, "challenge" | "onSignedIn"> & {
  requests: ReturnType<typeof useSignInRequests>;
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
        if (result.kind !== "signed-in") return result.kind;
        return (await onSignedIn(result.sessionToken)) ? "navigating" : "unavailable";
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
