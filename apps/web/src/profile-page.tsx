import { publicErrorPayloadSchema } from "@acme/api-contract";
import { APP_ROUTES, formatCopy, type PublicCopy } from "@acme/config";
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

function readDisplayNameError(error: unknown, fallback: string): string {
  const candidate: unknown = typeof error === "object" && error !== null ? Reflect.get(error, "data") : undefined;
  const parsed = publicErrorPayloadSchema.safeParse(candidate, { jitless: true });
  if (!parsed.success) return fallback;
  return parsed.data.issues?.find((item) => item.path === "displayName")?.message ?? fallback;
}

function methodLabel(copy: PublicCopy, method: LinkedMethod): string {
  return method === "google" ? copy.linkedMethodGoogleLabel : copy.linkedMethodEmailLabel;
}

function ProfileForm({
  copy,
  initialProfile,
  onSave,
}: {
  copy: PublicCopy;
  initialProfile: AccountProfile;
  onSave: (displayName: string) => Promise<AccountProfile>;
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
        setServerError(readDisplayNameError(error, copy.profileSaveErrorMessage));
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
        />
      )}
    </WorkspaceScreen>
  );
}
