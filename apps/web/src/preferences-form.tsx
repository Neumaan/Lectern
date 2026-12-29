import {
  formatCopy,
  localeTagSchema,
  timeZoneSchema,
  type DeckLanguageSettings,
  type PublicCopy,
  type PublicLocalization,
  type ThemeMode,
} from "@acme/config";
import { Button } from "@acme/ui";
import { useMutation } from "@tanstack/react-query";
import { useState, type SubmitEvent } from "react";
import { SaveOutcomeAlert, type FormSaveState } from "./form-helpers.tsx";
import {
  DeckLanguageField,
  FormattingPreview,
  InstructionsField,
  TextSettingField,
  ThemeField,
} from "./preferences-fields.tsx";
import { readFieldError } from "./rpc-errors.ts";
import { applyThemePreference } from "./theme-preference.ts";
import { preferencesQueryKey, workspaceClient } from "./workspace-client.ts";

export type AccountPreferences = {
  theme: ThemeMode;
  deckLanguage: string;
  deckLanguages: DeckLanguageSettings;
  regionalLocale: string;
  timeZone: string;
  personalInstructions: string;
  personalInstructionsMaxLength: number;
};

export type AccountPreferencesUpdate = Partial<
  Omit<AccountPreferences, "deckLanguages" | "personalInstructionsMaxLength">
>;

function buildUpdatePatch(current: AccountPreferences, draft: AccountPreferences): AccountPreferencesUpdate {
  const patch: AccountPreferencesUpdate = {};
  if (draft.theme !== current.theme) patch.theme = draft.theme;
  if (draft.deckLanguage !== current.deckLanguage) patch.deckLanguage = draft.deckLanguage;
  if (draft.regionalLocale !== current.regionalLocale) patch.regionalLocale = draft.regionalLocale;
  if (draft.timeZone !== current.timeZone) patch.timeZone = draft.timeZone;
  if (draft.personalInstructions !== current.personalInstructions) {
    patch.personalInstructions = draft.personalInstructions;
  }
  return patch;
}

function validatePreferences(copy: PublicCopy, draft: AccountPreferences, maxLength: number): string | null {
  const localeValid = localeTagSchema.safeParse(draft.regionalLocale, { jitless: true }).success;
  const timeZoneValid = timeZoneSchema.safeParse(draft.timeZone, { jitless: true }).success;
  if (!localeValid || !timeZoneValid) return copy.regionalFormatErrorMessage;
  if (draft.personalInstructions.length > maxLength) {
    return formatCopy(copy.personalInstructionsTooLongMessage, { max: maxLength });
  }
  return null;
}

/** The message for a refused save. The text field is the only one whose refusal has copy of its own. */
function saveErrorMessage(copy: PublicCopy, error: unknown) {
  return readFieldError(
    error,
    "personalInstructions",
    { too_long: copy.personalInstructionsTooLongMessage },
    copy.preferencesSaveErrorMessage,
  );
}

function usePreferencesState(
  copy: PublicCopy,
  initial: AccountPreferences,
  onSave: (update: AccountPreferencesUpdate) => Promise<AccountPreferences>,
) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [saveState, setSaveState] = useState<FormSaveState>({ kind: "idle" });
  const maxLength = saved.personalInstructionsMaxLength;
  const save = useMutation(
    {
      mutationFn: onSave,
      onSuccess: (stored) => {
        setSaved(stored);
        setDraft(stored);
        workspaceClient.queryClient.setQueryData(preferencesQueryKey, stored);
        applyThemePreference(stored.theme);
        setSaveState({ kind: "saved" });
      },
      onError: (error) => setSaveState({ kind: "failed", error, message: saveErrorMessage(copy, error) }),
    },
    workspaceClient.queryClient,
  );
  const patchDraft = (patch: Partial<AccountPreferences>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
    setSaveState({ kind: "idle" });
  };
  const submit = () => {
    if (save.isPending) return;
    const message = validatePreferences(copy, draft, maxLength);
    if (message !== null) return setSaveState({ kind: "validation", message });
    setSaveState({ kind: "idle" });
    const next = { ...draft, regionalLocale: draft.regionalLocale.trim(), timeZone: draft.timeZone.trim() };
    save.mutate(buildUpdatePatch(saved, next));
  };
  return { draft, saveState, maxLength, pending: save.isPending, patchDraft, submit };
}

function RegionalSettingsFields({
  copy,
  state,
}: {
  copy: PublicCopy;
  state: ReturnType<typeof usePreferencesState>;
}) {
  const localeValid = localeTagSchema.safeParse(state.draft.regionalLocale, { jitless: true }).success;
  const timeZoneValid = timeZoneSchema.safeParse(state.draft.timeZone, { jitless: true }).success;
  return (
    <>
      <TextSettingField
        description={copy.regionalLocaleDescription}
        disabled={state.pending}
        id="regional-locale-input"
        invalid={!localeValid}
        label={copy.regionalLocaleLabel}
        onChange={(regionalLocale) => state.patchDraft({ regionalLocale })}
        value={state.draft.regionalLocale}
      />
      <TextSettingField
        description={copy.timeZoneDescription}
        disabled={state.pending}
        id="time-zone-input"
        invalid={!timeZoneValid}
        label={copy.timeZoneLabel}
        onChange={(timeZone) => state.patchDraft({ timeZone })}
        value={state.draft.timeZone}
      />
    </>
  );
}

function PreferencesFieldsGroup(props: {
  copy: PublicCopy;
  localization: PublicLocalization;
  state: ReturnType<typeof usePreferencesState>;
}) {
  const { copy, localization, state } = props;
  const { draft, pending, patchDraft, maxLength } = state;
  return (
    <>
      <ThemeField copy={copy} disabled={pending} onChange={(theme) => patchDraft({ theme })} value={draft.theme} />
      <DeckLanguageField
        copy={copy}
        disabled={pending}
        onChange={(deckLanguage) => patchDraft({ deckLanguage })}
        options={draft.deckLanguages.offered}
        value={draft.deckLanguage}
      />
      <RegionalSettingsFields copy={copy} state={state} />
      <FormattingPreview
        copy={copy}
        localization={localization}
        regionalLocale={draft.regionalLocale}
        timeZone={draft.timeZone}
      />
      <InstructionsField
        copy={copy}
        disabled={pending}
        maxLength={maxLength}
        onChange={(personalInstructions) => patchDraft({ personalInstructions })}
        value={draft.personalInstructions}
      />
    </>
  );
}

export function PreferencesForm(props: {
  copy: PublicCopy;
  localization: PublicLocalization;
  initialPreferences: AccountPreferences;
  onSave: (update: AccountPreferencesUpdate) => Promise<AccountPreferences>;
}) {
  const state = usePreferencesState(props.copy, props.initialPreferences, props.onSave);
  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    state.submit();
  };
  return (
    <form aria-busy={state.pending} className="mt-6 grid max-w-md gap-6" onSubmit={handleSubmit}>
      <SaveOutcomeAlert
        copy={props.copy}
        onRetry={state.submit}
        savedMessage={props.copy.preferencesSavedMessage}
        saveState={state.saveState}
      />
      <PreferencesFieldsGroup copy={props.copy} localization={props.localization} state={state} />
      <div>
        <Button disabled={state.pending} type="submit">
          {state.pending ? props.copy.savingPreferencesLabel : props.copy.savePreferencesLabel}
        </Button>
      </div>
    </form>
  );
}
