import {
  formatCopy,
  formatDateTime,
  formatNumber,
  localeTagSchema,
  themeModeSchema,
  timeZoneSchema,
  type PublicCopy,
  type PublicLocalization,
  type ThemeMode,
} from "@acme/config";
import {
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
  Textarea,
} from "@acme/ui";
import { CountedFieldFooter } from "./form-helpers.tsx";

const samplePreviewDate = "2026-12-23T12:30:00.000Z";
const samplePreviewNumber = 12345.67;

const themeOptions = [
  { value: "system", labelKey: "themeSystemLabel" },
  { value: "light", labelKey: "themeLightLabel" },
  { value: "dark", labelKey: "themeDarkLabel" },
] as const satisfies readonly { value: ThemeMode; labelKey: keyof PublicCopy }[];

type PreviewProps = {
  copy: PublicCopy;
  localization: PublicLocalization;
  regionalLocale: string;
  timeZone: string;
};

function PreviewValues({ copy, preview }: { copy: PublicCopy; preview: PublicLocalization }) {
  return (
    <dl className="mt-2 grid gap-2 sm:grid-cols-2">
      <div>
        <dt className="text-muted-foreground">{copy.formattingPreviewDateLabel}</dt>
        <dd className="font-medium text-foreground" data-testid="preferences-preview-date">
          {formatDateTime(samplePreviewDate, preview)}
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground">{copy.formattingPreviewNumberLabel}</dt>
        <dd className="font-medium text-foreground" data-testid="preferences-preview-number">
          {formatNumber(samplePreviewNumber, preview)}
        </dd>
      </div>
    </dl>
  );
}

export function FormattingPreview({ copy, localization, regionalLocale, timeZone }: PreviewProps) {
  const parsedLocale = localeTagSchema.safeParse(regionalLocale, { jitless: true });
  const parsedTimeZone = timeZoneSchema.safeParse(timeZone, { jitless: true });
  const valid = parsedLocale.success && parsedTimeZone.success;
  const sectionClass = valid
    ? "rounded-md border border-border bg-surface px-4 py-3 text-sm"
    : "rounded-md border border-border bg-surface px-4 py-3 text-sm text-destructive";
  return (
    <section aria-label={copy.formattingPreviewLabel} className={sectionClass}>
      <h2 className="font-medium text-foreground">{copy.formattingPreviewLabel}</h2>
      {valid ? (
        <PreviewValues
          copy={copy}
          preview={{ ...localization, locale: parsedLocale.data, timeZone: parsedTimeZone.data }}
        />
      ) : (
        <p className="mt-1">{copy.regionalFormatErrorMessage}</p>
      )}
    </section>
  );
}

type ThemeFieldProps = {
  copy: PublicCopy;
  value: ThemeMode;
  disabled: boolean;
  onChange: (theme: ThemeMode) => void;
};

export function ThemeField({ copy, value, disabled, onChange }: ThemeFieldProps) {
  const handleChange = (next: unknown) => {
    const parsed = themeModeSchema.safeParse(next, { jitless: true });
    if (parsed.success) onChange(parsed.data);
  };
  return (
    <FieldSet>
      <FieldLegend>{copy.themeLabel}</FieldLegend>
      <p className="text-sm font-normal leading-normal text-muted-foreground" id="theme-mode-description">
        {copy.themeDescription}
      </p>
      <RadioGroup
        aria-describedby="theme-mode-description"
        className="mt-1 gap-3"
        disabled={disabled}
        onValueChange={handleChange}
        value={value}
      >
        {themeOptions.map((option) => (
          <div key={option.value} className="flex items-center gap-3">
            <RadioGroupItem
              aria-labelledby={`theme-mode-${option.value}-label`}
              id={`theme-mode-${option.value}`}
              value={option.value}
            />
            <Label htmlFor={`theme-mode-${option.value}`} id={`theme-mode-${option.value}-label`}>
              {copy[option.labelKey]}
            </Label>
          </div>
        ))}
      </RadioGroup>
    </FieldSet>
  );
}

export function DeckLanguageField(props: {
  copy: PublicCopy;
  value: string;
  options: readonly string[];
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <Field>
      <FieldLabel htmlFor="deck-language-select">{props.copy.deckLanguageLabel}</FieldLabel>
      <FieldDescription>{props.copy.deckLanguageDescription}</FieldDescription>
      <NativeSelect
        disabled={props.disabled}
        id="deck-language-select"
        onChange={(e) => props.onChange(e.target.value)}
        value={props.value}
      >
        {!props.options.includes(props.value) && (
          <option disabled value={props.value}>
            {props.value}
          </option>
        )}
        {props.options.map((language) => (
          <option key={language} value={language}>
            {language}
          </option>
        ))}
      </NativeSelect>
    </Field>
  );
}

export function TextSettingField(props: {
  id: string;
  label: string;
  description: string;
  value: string;
  invalid: boolean;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <Field invalid={props.invalid}>
      <FieldLabel htmlFor={props.id}>{props.label}</FieldLabel>
      <FieldDescription>{props.description}</FieldDescription>
      <Input
        aria-invalid={props.invalid}
        disabled={props.disabled}
        id={props.id}
        onChange={(e) => props.onChange(e.target.value)}
        value={props.value}
      />
    </Field>
  );
}

export function InstructionsField(props: {
  copy: PublicCopy;
  value: string;
  maxLength: number;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const { copy, value, maxLength, disabled, onChange } = props;
  const tooLong = value.length > maxLength;
  const errorId = "personal-instructions-error";
  const describedBy = tooLong
    ? `personal-instructions-description personal-instructions-count ${errorId}`
    : "personal-instructions-description personal-instructions-count";
  return (
    <Field invalid={tooLong}>
      <FieldLabel htmlFor="personal-instructions-input">{copy.personalInstructionsLabel}</FieldLabel>
      <FieldDescription id="personal-instructions-description">
        {copy.personalInstructionsDescription}
      </FieldDescription>
      <Textarea
        aria-describedby={describedBy}
        aria-errormessage={tooLong ? errorId : undefined}
        aria-invalid={tooLong}
        disabled={disabled}
        id="personal-instructions-input"
        onChange={(event) => onChange(event.target.value)}
        rows={5}
        value={value}
      />
      <CountedFieldFooter
        countId="personal-instructions-count"
        counterText={formatCopy(copy.personalInstructionsCounter, { count: value.length, max: maxLength })}
        errorId={errorId}
        errorMessage={tooLong ? formatCopy(copy.personalInstructionsTooLongMessage, { max: maxLength }) : null}
        overLimit={tooLong}
      />
    </Field>
  );
}
