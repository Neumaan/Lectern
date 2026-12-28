import { publicErrorPayloadSchema } from "@acme/api-contract";
import {
  APP_ROUTES,
  formatCopy,
  formatDateTime,
  formatNumber,
  localeTagSchema,
  themeModeSchema,
  timeZoneSchema,
  verifiedDeckLanguages,
  type PublicCopy,
  type PublicLocalization,
  type ThemeMode,
} from "@acme/config";
import {
  Alert,
  Button,
  Field,
  FieldDescription,
  FieldLabel,
  FieldLegend,
  FieldSet,
  Input,
  Label,
  NativeSelect,
  RadioGroup,
  RadioGroupItem,
  Spinner,
  Textarea,
} from "@acme/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { createLazyRoute } from "@tanstack/react-router";
import { useMemo, useState, type SubmitEvent } from "react";
import { applyThemePreference } from "./theme-preference.ts";
import { createWorkspaceAccountClient, workspaceClient } from "./workspace-client.ts";
import { useRuntimeShell, WorkspaceScreen } from "./workspace-screen.tsx";

export const preferencesPage = createLazyRoute(APP_ROUTES.preferences)({ component: PreferencesPage });

const preferencesQueryKey = ["account", "preferences"] as const;
const samplePreviewDate = "2026-12-23T12:30:00.000Z";
const samplePreviewNumber = 12345.67;

type AccountPreferences = {
  theme: ThemeMode;
  deckLanguage: string;
  regionalLocale: string;
  timeZone: string;
  personalInstructions: string;
  personalInstructionsMaxLength: number;
};

type AccountPreferencesUpdate = Partial<Omit<AccountPreferences, "personalInstructionsMaxLength">>;

const themeOptions = [
  { value: "system", labelKey: "themeSystemLabel" },
  { value: "light", labelKey: "themeLightLabel" },
  { value: "dark", labelKey: "themeDarkLabel" },
] as const satisfies readonly { value: ThemeMode; labelKey: keyof PublicCopy }[];

type SaveState = "idle" | "saved" | "failed" | "invalid-format" | "instructions-too-long";

function readBrowserDefaults(locale: string) {
  const rawLanguage = typeof navigator === "undefined" ? undefined : navigator.language;
  const language = localeTagSchema.safeParse(rawLanguage, { jitless: true });
  const rawTimeZone =
    typeof Intl === "undefined" ? undefined : Intl.DateTimeFormat(locale).resolvedOptions().timeZone;
  const timeZone = timeZoneSchema.safeParse(rawTimeZone, { jitless: true });
  return {
    ...(language.success ? { browserLanguage: language.data, browserLocale: language.data } : {}),
    ...(timeZone.success ? { browserTimeZone: timeZone.data } : {}),
  };
}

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

function readSaveErrorMessage(error: unknown, fallback: string): string {
  const candidate: unknown = typeof error === "object" && error !== null ? Reflect.get(error, "data") : undefined;
  const parsed = publicErrorPayloadSchema.safeParse(candidate, { jitless: true });
  if (!parsed.success) return fallback;
  const issue = parsed.data.issues?.find((item) => item.path === "personalInstructions");
  return issue ? issue.message : fallback;
}

function FormattingPreview({
  copy,
  localization,
  regionalLocale,
  timeZone,
}: {
  copy: PublicCopy;
  localization: PublicLocalization;
  regionalLocale: string;
  timeZone: string;
}) {
  const parsedLocale = localeTagSchema.safeParse(regionalLocale, { jitless: true });
  const parsedTimeZone = timeZoneSchema.safeParse(timeZone, { jitless: true });
  if (!parsedLocale.success || !parsedTimeZone.success) {
    return (
      <section
        aria-label={copy.formattingPreviewLabel}
        className="rounded-md border border-border bg-surface px-4 py-3 text-sm text-destructive"
      >
        <h2 className="font-medium text-foreground">{copy.formattingPreviewLabel}</h2>
        <p className="mt-1">{copy.regionalFormatErrorMessage}</p>
      </section>
    );
  }
  const previewLocalization: PublicLocalization = {
    ...localization,
    locale: parsedLocale.data,
    timeZone: parsedTimeZone.data,
  };
  return (
    <section
      aria-label={copy.formattingPreviewLabel}
      className="rounded-md border border-border bg-surface px-4 py-3 text-sm"
    >
      <h2 className="font-medium text-foreground">{copy.formattingPreviewLabel}</h2>
      <dl className="mt-2 grid gap-2 sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">{copy.formattingPreviewDateLabel}</dt>
          <dd className="font-medium text-foreground" data-testid="preferences-preview-date">
            {formatDateTime(samplePreviewDate, previewLocalization)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{copy.formattingPreviewNumberLabel}</dt>
          <dd className="font-medium text-foreground" data-testid="preferences-preview-number">
            {formatNumber(samplePreviewNumber, previewLocalization)}
          </dd>
        </div>
      </dl>
    </section>
  );
}

function PreferencesForm({
  copy,
  localization,
  initialPreferences,
  onSave,
}: {
  copy: PublicCopy;
  localization: PublicLocalization;
  initialPreferences: AccountPreferences;
  onSave: (update: AccountPreferencesUpdate) => Promise<AccountPreferences>;
}) {
  const [saved, setSaved] = useState<AccountPreferences>(initialPreferences);
  const [draft, setDraft] = useState<AccountPreferences>(initialPreferences);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveErrorMessage, setSaveErrorMessage] = useState<string | null>(null);
  const languageOptions = useMemo(() => {
    const offered: string[] = [...verifiedDeckLanguages];
    if (!offered.includes(draft.deckLanguage)) offered.push(draft.deckLanguage);
    return offered;
  }, [draft.deckLanguage]);
  const localeValid = localeTagSchema.safeParse(draft.regionalLocale, { jitless: true }).success;
  const timeZoneValid = timeZoneSchema.safeParse(draft.timeZone, { jitless: true }).success;
  const instructionsMaxLength = saved.personalInstructionsMaxLength;
  const instructionsLength = draft.personalInstructions.length;
  const instructionsTooLong = instructionsLength > instructionsMaxLength;
  const instructionsTooLongMessage = formatCopy(copy.personalInstructionsTooLongMessage, {
    max: instructionsMaxLength,
  });

  const save = useMutation(
    {
      mutationFn: onSave,
      onSuccess: (stored) => {
        setSaved(stored);
        setDraft(stored);
        setSaveErrorMessage(null);
        workspaceClient.queryClient.setQueryData(preferencesQueryKey, stored);
        applyThemePreference(stored.theme);
        setSaveState("saved");
      },
      onError: (error) => {
        setSaveErrorMessage(readSaveErrorMessage(error, copy.preferencesSaveErrorMessage));
        setSaveState("failed");
      },
    },
    workspaceClient.queryClient,
  );

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (save.isPending) return;
    if (!localeValid || !timeZoneValid) {
      setSaveState("invalid-format");
      return;
    }
    if (instructionsTooLong) {
      setSaveState("instructions-too-long");
      return;
    }
    setSaveState("idle");
    setSaveErrorMessage(null);
    save.mutate(
      buildUpdatePatch(saved, {
        ...draft,
        regionalLocale: draft.regionalLocale.trim(),
        timeZone: draft.timeZone.trim(),
      }),
    );
  };

  return (
    <form aria-busy={save.isPending} className="mt-6 grid max-w-md gap-6" onSubmit={handleSubmit}>
      {saveState === "saved" && <Alert title={copy.preferencesSavedMessage} variant="success" />}
      {saveState === "failed" && (
        <Alert title={saveErrorMessage ?? copy.preferencesSaveErrorMessage} variant="destructive" />
      )}
      {saveState === "invalid-format" && <Alert title={copy.regionalFormatErrorMessage} variant="destructive" />}
      {saveState === "instructions-too-long" && <Alert title={instructionsTooLongMessage} variant="destructive" />}
      <FieldSet>
        <FieldLegend>{copy.themeLabel}</FieldLegend>
        <p className="text-sm font-normal leading-normal text-muted-foreground" id="theme-mode-description">
          {copy.themeDescription}
        </p>
        <RadioGroup
          aria-describedby="theme-mode-description"
          className="mt-1 gap-3"
          disabled={save.isPending}
          onValueChange={(value) => {
            const parsed = themeModeSchema.safeParse(value, { jitless: true });
            if (!parsed.success) return;
            setDraft((prev) => ({ ...prev, theme: parsed.data }));
            setSaveState("idle");
          }}
          value={draft.theme}
        >
          {themeOptions.map((option) => {
            const id = `theme-mode-${option.value}`;
            const labelId = `${id}-label`;
            return (
              <div key={option.value} className="flex items-center gap-3">
                <RadioGroupItem aria-labelledby={labelId} id={id} value={option.value} />
                <Label htmlFor={id} id={labelId}>
                  {copy[option.labelKey]}
                </Label>
              </div>
            );
          })}
        </RadioGroup>
      </FieldSet>
      <Field>
        <FieldLabel htmlFor="deck-language-select">{copy.deckLanguageLabel}</FieldLabel>
        <FieldDescription>{copy.deckLanguageDescription}</FieldDescription>
        <NativeSelect
          disabled={save.isPending}
          id="deck-language-select"
          onChange={(event) => {
            const { value } = event.target;
            setDraft((prev) => ({ ...prev, deckLanguage: value }));
            setSaveState("idle");
          }}
          value={draft.deckLanguage}
        >
          {languageOptions.map((language) => (
            <option key={language} value={language}>
              {language}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field invalid={!localeValid}>
        <FieldLabel htmlFor="regional-locale-input">{copy.regionalLocaleLabel}</FieldLabel>
        <FieldDescription>{copy.regionalLocaleDescription}</FieldDescription>
        <Input
          aria-invalid={!localeValid}
          disabled={save.isPending}
          id="regional-locale-input"
          onChange={(event) => {
            const { value } = event.target;
            setDraft((prev) => ({ ...prev, regionalLocale: value }));
            setSaveState("idle");
          }}
          value={draft.regionalLocale}
        />
      </Field>
      <Field invalid={!timeZoneValid}>
        <FieldLabel htmlFor="time-zone-input">{copy.timeZoneLabel}</FieldLabel>
        <FieldDescription>{copy.timeZoneDescription}</FieldDescription>
        <Input
          aria-invalid={!timeZoneValid}
          disabled={save.isPending}
          id="time-zone-input"
          onChange={(event) => {
            const { value } = event.target;
            setDraft((prev) => ({ ...prev, timeZone: value }));
            setSaveState("idle");
          }}
          value={draft.timeZone}
        />
      </Field>
      <FormattingPreview
        copy={copy}
        localization={localization}
        regionalLocale={draft.regionalLocale}
        timeZone={draft.timeZone}
      />
      <Field invalid={instructionsTooLong}>
        <FieldLabel htmlFor="personal-instructions-input">{copy.personalInstructionsLabel}</FieldLabel>
        <FieldDescription id="personal-instructions-description">
          {copy.personalInstructionsDescription}
        </FieldDescription>
        <Textarea
          aria-describedby={
            instructionsTooLong
              ? "personal-instructions-description personal-instructions-count personal-instructions-error"
              : "personal-instructions-description personal-instructions-count"
          }
          aria-errormessage={instructionsTooLong ? "personal-instructions-error" : undefined}
          aria-invalid={instructionsTooLong}
          disabled={save.isPending}
          id="personal-instructions-input"
          onChange={(event) => {
            const { value } = event.target;
            setDraft((prev) => ({ ...prev, personalInstructions: value }));
            setSaveState("idle");
            setSaveErrorMessage(null);
          }}
          rows={5}
          value={draft.personalInstructions}
        />
        <div className="flex items-start justify-between gap-4 text-sm">
          {instructionsTooLong ? (
            <p className="text-destructive" id="personal-instructions-error">
              {instructionsTooLongMessage}
            </p>
          ) : (
            <span />
          )}
          <span
            aria-live="polite"
            className={instructionsTooLong ? "shrink-0 text-destructive" : "shrink-0 text-muted-foreground"}
            id="personal-instructions-count"
          >
            {formatCopy(copy.personalInstructionsCounter, {
              count: instructionsLength,
              max: instructionsMaxLength,
            })}
          </span>
        </div>
      </Field>
      <div>
        <Button disabled={save.isPending} type="submit">
          {save.isPending ? copy.savingPreferencesLabel : copy.savePreferencesLabel}
        </Button>
      </div>
    </form>
  );
}

export function PreferencesPage() {
  const { content, screen } = useRuntimeShell();
  const { copy } = content;
  const accountClient = useMemo(() => createWorkspaceAccountClient(), []);
  const preferences = useQuery(
    {
      queryKey: preferencesQueryKey,
      queryFn: async () => {
        const stored = await accountClient.account.preferences.get(
          readBrowserDefaults(screen.localization.locale),
        );
        applyThemePreference(stored.theme);
        return stored;
      },
    },
    workspaceClient.queryClient,
  );

  return (
    <WorkspaceScreen {...screen} heading={copy.preferencesHeading}>
      <p>{copy.preferencesIntro}</p>
      {preferences.isPending && (
        <div className="mt-6">
          <Spinner />
        </div>
      )}
      {preferences.isError && (
        <div className="mt-6 grid max-w-md gap-4">
          <Alert title={copy.preferencesLoadErrorMessage} variant="destructive" />
          <div>
            <Button
              onClick={() => {
                void preferences.refetch();
              }}
              type="button"
              variant="outline"
            >
              {copy.retryLabel}
            </Button>
          </div>
        </div>
      )}
      {preferences.isSuccess && (
        <PreferencesForm
          copy={copy}
          initialPreferences={preferences.data}
          localization={screen.localization}
          onSave={(update) => accountClient.account.preferences.update(update)}
        />
      )}
    </WorkspaceScreen>
  );
}
