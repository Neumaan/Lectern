import type { AccountProfileLinkedMethod } from "@acme/api-contract";
import { formatCopy, type PublicCopy } from "@acme/config";
import {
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
} from "@acme/ui";
import { useMutation } from "@tanstack/react-query";
import { useState, type SubmitEvent } from "react";
import { CountedFieldFooter, SaveOutcomeAlert, type FormSaveState } from "./form-helpers.tsx";
import { ChangeEmailSection, type AccountProfile } from "./profile-email-section.tsx";
import { readFieldError } from "./rpc-errors.ts";
import { profileQueryKey, workspaceClient } from "./workspace-client.ts";

function avatarInitials(displayName: string, email: string | null): string {
  const source = displayName.trim().length > 0 ? displayName.trim() : (email?.trim() ?? "");
  return source.length > 0 ? source.slice(0, 1).toUpperCase() : "?";
}

function methodLabel(copy: PublicCopy, method: AccountProfileLinkedMethod): string {
  return method === "google" ? copy.linkedMethodGoogleLabel : copy.linkedMethodEmailLabel;
}

function ProfileDetailsCard({ copy, profile }: { copy: PublicCopy; profile: AccountProfile }) {
  return (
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
  );
}

function DisplayNameField(props: {
  copy: PublicCopy;
  value: string;
  maxLength: number;
  disabled: boolean;
  validationMessage: string | null;
  onChange: (value: string) => void;
}) {
  const { copy, value, maxLength, disabled, validationMessage, onChange } = props;
  const length = value.trim().length;
  const errorId = "display-name-error";
  const describedBy =
    validationMessage === null
      ? "display-name-description display-name-count"
      : `display-name-description display-name-count ${errorId}`;
  return (
    <Field invalid={validationMessage !== null}>
      <FieldLabel htmlFor="display-name-input">{copy.displayNameLabel}</FieldLabel>
      <FieldDescription id="display-name-description">
        {formatCopy(copy.displayNameDescription, { max: maxLength })}
      </FieldDescription>
      <Input
        aria-describedby={describedBy}
        aria-errormessage={validationMessage === null ? undefined : errorId}
        aria-invalid={validationMessage !== null}
        disabled={disabled}
        id="display-name-input"
        onChange={(event) => onChange(event.target.value)}
        value={value}
      />
      <CountedFieldFooter
        countId="display-name-count"
        counterText={formatCopy(copy.displayNameCounter, { count: length, max: maxLength })}
        errorId={errorId}
        errorMessage={validationMessage}
        overLimit={length > maxLength}
      />
    </Field>
  );
}

function validateDisplayName(copy: PublicCopy, trimmedLength: number, maxLength: number): string | null {
  if (trimmedLength === 0) return copy.displayNameRequiredMessage;
  if (trimmedLength > maxLength) return formatCopy(copy.displayNameTooLongMessage, { max: maxLength });
  return null;
}

function useProfileMutation(
  copy: PublicCopy,
  onSave: (displayName: string) => Promise<AccountProfile>,
  onSaved: (updated: AccountProfile) => void,
  setSaveState: (state: FormSaveState) => void,
) {
  return useMutation(
    {
      mutationFn: onSave,
      onSuccess: (updated) => {
        onSaved(updated);
        workspaceClient.queryClient.setQueryData(profileQueryKey, updated);
        setSaveState({ kind: "saved" });
      },
      onError: (error) => {
        const message = readFieldError(
          error,
          "displayName",
          { required: copy.displayNameRequiredMessage, too_long: copy.displayNameTooLongMessage },
          copy.profileSaveErrorMessage,
        );
        setSaveState({ kind: "failed", error, message });
      },
    },
    workspaceClient.queryClient,
  );
}

function useProfileNameState(
  copy: PublicCopy,
  initial: AccountProfile,
  onSave: (displayName: string) => Promise<AccountProfile>,
) {
  const [profile, setProfile] = useState(initial);
  const [draftName, setDraftName] = useState(initial.displayName);
  const [saveState, setSaveState] = useState<FormSaveState>({ kind: "idle" });
  const trimmed = draftName.trim();
  const maxLength = profile.displayNameMaxLength;
  const save = useProfileMutation(
    copy,
    onSave,
    (u) => {
      setProfile(u);
      setDraftName(u.displayName);
    },
    setSaveState,
  );
  const submit = () => {
    if (save.isPending) return;
    const message = validateDisplayName(copy, trimmed.length, maxLength);
    if (message !== null) return setSaveState({ kind: "validation", message });
    setSaveState({ kind: "idle" });
    save.mutate(trimmed);
  };
  return {
    profile,
    setProfile,
    draftName,
    setDraftName,
    saveState,
    setSaveState,
    maxLength,
    validationMessage:
      saveState.kind === "validation" ? saveState.message : displayNameLengthMessage(copy, trimmed, maxLength),
    pending: save.isPending,
    submit,
  };
}

function displayNameLengthMessage(copy: PublicCopy, displayName: string, maxLength: number) {
  return displayName.length > maxLength ? formatCopy(copy.displayNameTooLongMessage, { max: maxLength }) : null;
}

function ProfileAvatarHeader({ copy, profile }: { copy: PublicCopy; profile: AccountProfile }) {
  return (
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
  );
}

function ProfileNameForm({ copy, state }: { copy: PublicCopy; state: ReturnType<typeof useProfileNameState> }) {
  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    state.submit();
  };
  return (
    <form aria-busy={state.pending} className="grid gap-5" onSubmit={handleSubmit}>
      <SaveOutcomeAlert
        copy={copy}
        onRetry={state.submit}
        savedMessage={copy.profileSavedMessage}
        saveState={state.saveState}
      />
      <DisplayNameField
        copy={copy}
        disabled={state.pending}
        maxLength={state.maxLength}
        onChange={(value) => {
          state.setDraftName(value);
          state.setSaveState({ kind: "idle" });
        }}
        validationMessage={state.validationMessage}
        value={state.draftName}
      />
      <div>
        <Button disabled={state.pending} type="submit">
          {state.pending ? copy.savingProfileLabel : copy.saveProfileLabel}
        </Button>
      </div>
    </form>
  );
}

export function ProfileForm(props: {
  copy: PublicCopy;
  initialProfile: AccountProfile;
  onSave: (displayName: string) => Promise<AccountProfile>;
  onStartEmailChange: (email: string) => Promise<{ status: "verification-sent"; email: string }>;
  onVerifyEmailChange: (email: string, code: string) => Promise<AccountProfile>;
}) {
  const state = useProfileNameState(props.copy, props.initialProfile, props.onSave);
  const handleVerifyEmail = async (email: string, code: string) => {
    const updated = await props.onVerifyEmailChange(email, code);
    state.setProfile(updated);
    workspaceClient.queryClient.setQueryData(profileQueryKey, updated);
    return updated;
  };
  return (
    <div className="mt-6 grid max-w-md gap-6">
      <ProfileAvatarHeader copy={props.copy} profile={state.profile} />
      <ProfileNameForm copy={props.copy} state={state} />
      <ProfileDetailsCard copy={props.copy} profile={state.profile} />
      <ChangeEmailSection copy={props.copy} onStart={props.onStartEmailChange} onVerify={handleVerifyEmail} />
    </div>
  );
}
