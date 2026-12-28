import { publicErrorPayloadSchema, serviceErrorPayloadSchema } from "@acme/api-contract";
import { APP_ROUTES, formatCopy, SIGN_OUT_PATH, type PublicCopy } from "@acme/config";
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Field,
  FieldDescription,
  FieldLabel,
  Input,
  Spinner,
} from "@acme/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { createLazyRoute } from "@tanstack/react-router";
import { useMemo, useState, type SubmitEvent } from "react";
import { createWorkspaceAccountClient, workspaceClient } from "./workspace-client.ts";
import { useRuntimeShell, WorkspaceScreen } from "./workspace-screen.tsx";

export const profilePage = createLazyRoute(APP_ROUTES.profile)({ component: ProfilePage });

const profileQueryKey = ["account", "profile"] as const;

type LinkedMethod = "email" | "google";

type AccountProfile = {
  displayName: string;
  displayNameMaxLength: number;
  email: string | null;
  avatarUrl: string | null;
  linkedMethods: LinkedMethod[];
};

type SaveState = "idle" | "saved" | "failed" | "required" | "too-long";

function avatarInitials(displayName: string, email: string | null): string {
  const trimmedName = displayName.trim();
  const source = trimmedName.length > 0 ? trimmedName : (email?.trim() ?? "");
  return source.length > 0 ? source.slice(0, 1).toUpperCase() : "?";
}

function readFieldError(error: unknown, path: string, fallback: string): string {
  const candidate: unknown = typeof error === "object" && error !== null ? Reflect.get(error, "data") : undefined;
  const parsed = publicErrorPayloadSchema.safeParse(candidate, { jitless: true });
  if (!parsed.success) return fallback;
  return parsed.data.issues?.find((item) => item.path === path)?.message ?? fallback;
}

function readServiceError(
  error: unknown,
  path: string,
  fallback: string,
): { reauthRequired: true } | { reauthRequired: false; message: string } {
  const candidate: unknown = typeof error === "object" && error !== null ? Reflect.get(error, "data") : undefined;
  const parsed = serviceErrorPayloadSchema.safeParse(candidate, { jitless: true });
  if (!parsed.success) return { reauthRequired: false, message: fallback };
  if (parsed.data.code === "REVERIFICATION_REQUIRED") return { reauthRequired: true };
  return {
    reauthRequired: false,
    message: parsed.data.issues?.find((item) => item.path === path)?.message ?? fallback,
  };
}

function methodLabel(copy: PublicCopy, method: LinkedMethod): string {
  return method === "google" ? copy.linkedMethodGoogleLabel : copy.linkedMethodEmailLabel;
}

type EmailChangeStep =
  | { kind: "idle" }
  | { kind: "awaiting-code"; email: string }
  | { kind: "reauth-required" }
  | { kind: "updated" };

function ChangeEmailSection({
  copy,
  onStart,
  onVerify,
}: {
  copy: PublicCopy;
  onStart: (email: string) => Promise<{ status: "verification-sent"; email: string }>;
  onVerify: (email: string, code: string) => Promise<AccountProfile>;
}) {
  const [step, setStep] = useState<EmailChangeStep>({ kind: "idle" });
  const [draftEmail, setDraftEmail] = useState("");
  const [draftCode, setDraftCode] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const start = useMutation(
    {
      mutationFn: onStart,
      onSuccess: (result) => {
        setErrorMessage(null);
        setDraftCode("");
        setStep({ kind: "awaiting-code", email: result.email });
      },
      onError: (error) => {
        const mapped = readServiceError(error, "email", copy.emailChangeErrorMessage);
        if (mapped.reauthRequired) {
          setErrorMessage(null);
          setStep({ kind: "reauth-required" });
          return;
        }
        setErrorMessage(mapped.message);
      },
    },
    workspaceClient.queryClient,
  );

  const verify = useMutation(
    {
      mutationFn: ({ email, code }: { email: string; code: string }) => onVerify(email, code),
      onSuccess: () => {
        setErrorMessage(null);
        setDraftEmail("");
        setDraftCode("");
        setStep({ kind: "updated" });
      },
      onError: (error) => {
        const mapped = readServiceError(error, "code", copy.emailChangeErrorMessage);
        if (mapped.reauthRequired) {
          setErrorMessage(null);
          setStep({ kind: "reauth-required" });
          return;
        }
        setErrorMessage(mapped.message);
      },
    },
    workspaceClient.queryClient,
  );

  const busy = start.isPending || verify.isPending;

  const handleStart = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const trimmed = draftEmail.trim();
    if (!trimmed.includes("@")) {
      setErrorMessage(copy.emailChangeInvalidEmailMessage);
      return;
    }
    setErrorMessage(null);
    start.mutate(trimmed);
  };

  const handleVerify = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || step.kind !== "awaiting-code") return;
    const trimmedCode = draftCode.trim();
    if (trimmedCode.length === 0) {
      setErrorMessage(copy.emailChangeInvalidCodeMessage);
      return;
    }
    setErrorMessage(null);
    verify.mutate({ email: step.email, code: trimmedCode });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.changeEmailHeading}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4 text-sm">
        <p className="text-muted-foreground">{copy.changeEmailDescription}</p>
        {step.kind === "updated" && <Alert title={copy.emailChangeSuccessMessage} variant="success" />}
        {step.kind === "reauth-required" ? (
          <div className="grid gap-3">
            <Alert title={copy.emailChangeReauthHeading} variant="destructive">
              {copy.emailChangeReauthBody}
            </Alert>
            <form action={SIGN_OUT_PATH} method="post">
              <Button type="submit">{copy.signInAgainLabel}</Button>
            </form>
          </div>
        ) : step.kind === "awaiting-code" ? (
          <form aria-busy={busy} className="grid gap-4" onSubmit={handleVerify}>
            {errorMessage !== null && <Alert title={errorMessage} variant="destructive" />}
            <p className="text-foreground">{formatCopy(copy.emailChangeCodePrompt, { email: step.email })}</p>
            <Field invalid={errorMessage !== null}>
              <FieldLabel htmlFor="email-change-code-input">{copy.emailChangeCodeLabel}</FieldLabel>
              <Input
                autoComplete="one-time-code"
                disabled={busy}
                id="email-change-code-input"
                inputMode="numeric"
                onChange={(event) => {
                  setDraftCode(event.target.value);
                  setErrorMessage(null);
                }}
                value={draftCode}
              />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy} type="submit">
                {verify.isPending ? copy.verifyingEmailChangeLabel : copy.verifyEmailChangeLabel}
              </Button>
              <Button
                disabled={busy}
                onClick={() => {
                  setErrorMessage(null);
                  setDraftCode("");
                  setStep({ kind: "idle" });
                }}
                type="button"
                variant="outline"
              >
                {copy.cancelEmailChangeLabel}
              </Button>
            </div>
          </form>
        ) : (
          <form aria-busy={busy} className="grid gap-4" noValidate onSubmit={handleStart}>
            {errorMessage !== null && <Alert title={errorMessage} variant="destructive" />}
            <Field invalid={errorMessage !== null}>
              <FieldLabel htmlFor="new-email-input">{copy.newEmailLabel}</FieldLabel>
              <Input
                autoComplete="email"
                disabled={busy}
                id="new-email-input"
                onChange={(event) => {
                  setDraftEmail(event.target.value);
                  setErrorMessage(null);
                  if (step.kind === "updated") setStep({ kind: "idle" });
                }}
                type="email"
                value={draftEmail}
              />
            </Field>
            <div>
              <Button disabled={busy} type="submit">
                {start.isPending ? copy.sendingEmailChangeCodeLabel : copy.sendEmailChangeCodeLabel}
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

function ProfileForm({
  copy,
  initialProfile,
  onSave,
  onStartEmailChange,
  onVerifyEmailChange,
}: {
  copy: PublicCopy;
  initialProfile: AccountProfile;
  onSave: (displayName: string) => Promise<AccountProfile>;
  onStartEmailChange: (email: string) => Promise<{ status: "verification-sent"; email: string }>;
  onVerifyEmailChange: (email: string, code: string) => Promise<AccountProfile>;
}) {
  const [profile, setProfile] = useState<AccountProfile>(initialProfile);
  const [draftName, setDraftName] = useState<string>(initialProfile.displayName);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [serverError, setServerError] = useState<string | null>(null);

  const trimmed = draftName.trim();
  const maxLength = profile.displayNameMaxLength;
  const tooLong = trimmed.length > maxLength;
  const tooLongMessage = formatCopy(copy.displayNameTooLongMessage, { max: maxLength });
  const validationMessage =
    saveState === "required"
      ? copy.displayNameRequiredMessage
      : tooLong || saveState === "too-long"
        ? tooLongMessage
        : null;

  const save = useMutation(
    {
      mutationFn: onSave,
      onSuccess: (updated) => {
        setProfile(updated);
        setDraftName(updated.displayName);
        setServerError(null);
        workspaceClient.queryClient.setQueryData(profileQueryKey, updated);
        setSaveState("saved");
      },
      onError: (error) => {
        setServerError(readFieldError(error, "displayName", copy.profileSaveErrorMessage));
        setSaveState("failed");
      },
    },
    workspaceClient.queryClient,
  );

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (save.isPending) return;
    if (trimmed.length === 0) {
      setSaveState("required");
      return;
    }
    if (tooLong) {
      setSaveState("too-long");
      return;
    }
    setSaveState("idle");
    setServerError(null);
    save.mutate(trimmed);
  };

  return (
    <div className="mt-6 grid max-w-md gap-6">
      <div className="flex items-center gap-4">
        <Avatar
          alt={copy.profileAvatarAlt}
          fallback={avatarInitials(profile.displayName, profile.email)}
          size="lg"
          {...(profile.avatarUrl === null ? {} : { src: profile.avatarUrl })}
        />
        <p className="font-medium text-foreground">
          {profile.displayName.length > 0 ? profile.displayName : (profile.email ?? "")}
        </p>
      </div>
      <form aria-busy={save.isPending} className="grid gap-5" onSubmit={handleSubmit}>
        {saveState === "saved" && <Alert title={copy.profileSavedMessage} variant="success" />}
        {saveState === "failed" && (
          <Alert title={serverError ?? copy.profileSaveErrorMessage} variant="destructive" />
        )}
        {saveState === "required" && <Alert title={copy.displayNameRequiredMessage} variant="destructive" />}
        {saveState === "too-long" && <Alert title={tooLongMessage} variant="destructive" />}
        <Field invalid={validationMessage !== null}>
          <FieldLabel htmlFor="display-name-input">{copy.displayNameLabel}</FieldLabel>
          <FieldDescription id="display-name-description">
            {formatCopy(copy.displayNameDescription, { max: maxLength })}
          </FieldDescription>
          <Input
            aria-describedby={
              validationMessage === null
                ? "display-name-description display-name-count"
                : "display-name-description display-name-count display-name-error"
            }
            aria-errormessage={validationMessage === null ? undefined : "display-name-error"}
            aria-invalid={validationMessage !== null}
            disabled={save.isPending}
            id="display-name-input"
            onChange={(event) => {
              setDraftName(event.target.value);
              setSaveState("idle");
              setServerError(null);
            }}
            value={draftName}
          />
          <div className="flex items-start justify-between gap-4 text-sm">
            {validationMessage === null ? (
              <span />
            ) : (
              <p className="text-destructive" id="display-name-error">
                {validationMessage}
              </p>
            )}
            <span
              aria-live="polite"
              className={tooLong ? "shrink-0 text-destructive" : "shrink-0 text-muted-foreground"}
              id="display-name-count"
            >
              {formatCopy(copy.displayNameCounter, { count: trimmed.length, max: maxLength })}
            </span>
          </div>
        </Field>
        <div>
          <Button disabled={save.isPending} type="submit">
            {save.isPending ? copy.savingProfileLabel : copy.saveProfileLabel}
          </Button>
        </div>
      </form>
      <Card>
        <CardHeader>
          <CardTitle>{copy.profileDetailsHeading}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 text-sm">
          <div>
            <p className="text-muted-foreground">{copy.verifiedEmailLabel}</p>
            <p className="mt-1 font-medium text-foreground" data-testid="profile-email">
              {profile.email ?? copy.verifiedEmailUnavailableMessage}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">{copy.linkedMethodsLabel}</p>
            {profile.linkedMethods.length === 0 ? (
              <p className="mt-1 text-foreground">{copy.linkedMethodsUnavailableMessage}</p>
            ) : (
              <ul aria-label={copy.linkedMethodsLabel} className="mt-2 flex flex-wrap gap-2">
                {profile.linkedMethods.map((method) => (
                  <li key={method}>
                    <Badge variant="secondary">{methodLabel(copy, method)}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </CardContent>
      </Card>
      <ChangeEmailSection
        copy={copy}
        onStart={onStartEmailChange}
        onVerify={async (email, code) => {
          const updated = await onVerifyEmailChange(email, code);
          setProfile(updated);
          workspaceClient.queryClient.setQueryData(profileQueryKey, updated);
          return updated;
        }}
      />
    </div>
  );
}

export function ProfilePage() {
  const { content, screen } = useRuntimeShell();
  const { copy } = content;
  const accountClient = useMemo(() => createWorkspaceAccountClient(), []);
  const profile = useQuery(
    {
      queryKey: profileQueryKey,
      queryFn: () => accountClient.account.profile.get({}),
    },
    workspaceClient.queryClient,
  );

  return (
    <WorkspaceScreen {...screen} heading={copy.profileHeading}>
      <p>{copy.profileIntro}</p>
      {profile.isPending && (
        <div className="mt-6">
          <Spinner />
        </div>
      )}
      {profile.isError && (
        <div className="mt-6 grid max-w-md gap-4">
          <Alert title={copy.profileLoadErrorMessage} variant="destructive" />
          <div>
            <Button
              onClick={() => {
                void profile.refetch();
              }}
              type="button"
              variant="outline"
            >
              {copy.retryLabel}
            </Button>
          </div>
        </div>
      )}
      {profile.isSuccess && (
        <ProfileForm
          copy={copy}
          initialProfile={profile.data}
          onSave={(displayName) => accountClient.account.profile.update({ displayName })}
          onStartEmailChange={(email) => accountClient.account.profile.email.change({ email })}
          onVerifyEmailChange={(email, code) => accountClient.account.profile.email.verify({ email, code })}
        />
      )}
    </WorkspaceScreen>
  );
}
