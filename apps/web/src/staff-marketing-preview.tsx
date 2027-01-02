import {
  formatCopy,
  marketingSettingsFor,
  projectPublicContent,
  type ProductSettings,
  type PublicCopy,
  type UiLabels,
} from "@acme/config";
import { Alert, Badge, Button } from "@acme/ui";
import { useState } from "react";
import {
  PREVIEW_COPY,
  PREVIEW_THEMES,
  PREVIEW_WIDTHS,
  formatCountriesValue,
  formatPreviewMeta,
  type PreviewTheme,
  type PreviewWidth,
} from "./staff-marketing-preview-copy.ts";

declare const __PUBLIC_SITE_ORIGIN__: string;

export function ReviewChangesContent({
  copy,
  notForSale = [],
  changedFields,
}: {
  copy: PublicCopy;
  notForSale?: readonly { label: string; intervalMonths?: number | undefined }[] | undefined;
  changedFields: readonly string[];
}) {
  const names = notForSale.map(({ label, intervalMonths }) =>
    intervalMonths === undefined
      ? label
      : formatCopy(copy.staffConsolePlanInterval, { plan: label, months: intervalMonths }),
  );
  return (
    <>
      {names.length > 0 && (
        <Alert variant="warning" title={copy.staffConsoleNotForSale}>
          {names.join(", ")}
        </Alert>
      )}
      {changedFields.length === 0 ? (
        <p className="text-muted-foreground">{copy.staffConsoleNoChangesMessage}</p>
      ) : (
        <div>
          <p className="text-sm font-medium">{copy.staffConsoleChangedFieldsLabel}</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {changedFields.map((field) => (
              <li key={field}>
                <Badge variant="secondary">{field}</Badge>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

type MarketingSettings = ReturnType<typeof marketingSettingsFor>;

function resolvedMarketing(settings: ProductSettings): MarketingSettings {
  return (
    projectPublicContent({ ...settings, marketing: settings.marketing ?? {} }).marketing ??
    marketingSettingsFor(settings)
  );
}

function PreviewWidthControls({
  width,
  onWidthChange,
}: {
  width: PreviewWidth;
  onWidthChange: (value: PreviewWidth) => void;
}) {
  return (
    <fieldset className="m-0 flex flex-wrap gap-1.5 border-0 p-0">
      <legend className="sr-only">{PREVIEW_COPY.viewportWidthLabel}</legend>
      {PREVIEW_WIDTHS.map((preset) => (
        <Button
          aria-pressed={width === preset.width}
          key={preset.id}
          onClick={() => onWidthChange(preset.width)}
          size="sm"
          type="button"
          variant={width === preset.width ? "default" : "outline"}
        >
          {preset.label}
        </Button>
      ))}
    </fieldset>
  );
}

function PreviewThemeControls({
  theme,
  onThemeChange,
}: {
  theme: PreviewTheme;
  onThemeChange: (value: PreviewTheme) => void;
}) {
  return (
    <fieldset className="m-0 flex flex-wrap gap-1.5 border-0 p-0">
      <legend className="sr-only">{PREVIEW_COPY.appearanceLabel}</legend>
      {PREVIEW_THEMES.map((preset) => (
        <Button
          aria-pressed={theme === preset.id}
          key={preset.id}
          onClick={() => onThemeChange(preset.id)}
          size="sm"
          type="button"
          variant={theme === preset.id ? "default" : "outline"}
        >
          {preset.label}
        </Button>
      ))}
    </fieldset>
  );
}

function PreviewControls({
  width,
  theme,
  onWidthChange,
  onThemeChange,
}: {
  width: PreviewWidth;
  theme: PreviewTheme;
  onWidthChange: (value: PreviewWidth) => void;
  onThemeChange: (value: PreviewTheme) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <PreviewWidthControls onWidthChange={onWidthChange} width={width} />
      <PreviewThemeControls onThemeChange={onThemeChange} theme={theme} />
    </div>
  );
}

function PreviewHeader({ header }: { header: MarketingSettings["header"] }) {
  if (header.length === 0) return null;
  return (
    <header className="border-b border-border pb-3" data-preview-header="">
      <ul className="flex flex-wrap items-start gap-3 text-sm">
        {header.map((item) => (
          <li className="space-y-1" key={`${item.position}-${item.label}`}>
            <span className="font-medium text-foreground">{item.label}</span>
            {"items" in item && (
              <ul className="flex flex-wrap gap-x-2 gap-y-1 text-xs text-muted-foreground">
                {item.items.map((child) => (
                  <li key={`${child.href}-${child.label}`}>{child.label}</li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </header>
  );
}

function PreviewSections({ sections }: { sections: MarketingSettings["sections"] }) {
  if (sections.length === 0) return null;
  return (
    <div className="space-y-2" data-preview-sections="">
      {sections.map((section) => (
        <article className="space-y-1 rounded-md border border-border bg-surface p-3" key={section.key}>
          <h4 className="font-medium text-foreground">{section.headline}</h4>
          {section.body !== undefined && <p className="text-sm text-muted-foreground">{section.body}</p>}
          {section.action !== undefined && (
            <div>
              <Badge variant="secondary">{section.action.label}</Badge>
            </div>
          )}
        </article>
      ))}
    </div>
  );
}

function PreviewSettingsList({ uiLabels, marketing }: { uiLabels: UiLabels; marketing: MarketingSettings }) {
  const moving = marketing.motionPreset === "story";
  const motionLabel = moving ? uiLabels.staffConsoleMotionStoryLabel : uiLabels.staffConsoleMotionStillLabel;
  const intervalLabel =
    marketing.defaultBillingInterval === "annual"
      ? uiLabels.staffConsoleIntervalAnnualLabel
      : uiLabels.staffConsoleIntervalMonthlyLabel;
  return (
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-2 border-t border-border pt-3 text-sm">
      <div>
        <dt className="text-muted-foreground">{uiLabels.staffConsoleMotionPresetLabel}</dt>
        <dd className="flex items-center gap-2">
          <span aria-hidden="true" className={moving ? "inline-block motion-safe:animate-pulse" : "inline-block"}>
            ●
          </span>
          <span>{motionLabel}</span>
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground">{uiLabels.staffConsoleDefaultIntervalLabel}</dt>
        <dd>{intervalLabel}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">{PREVIEW_COPY.recommendedPlanLabel}</dt>
        <dd>{marketing.recommendedPlan ?? PREVIEW_COPY.noPlanLabel}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">{PREVIEW_COPY.countriesLabel}</dt>
        <dd className="break-words">{formatCountriesValue(marketing.countries)}</dd>
      </div>
    </dl>
  );
}

function PreviewFooter({ footer, copyright }: { footer: MarketingSettings["footer"]; copyright: string }) {
  if (footer.length === 0 && copyright.length === 0) return null;
  return (
    <footer className="space-y-3 border-t border-border pt-3 text-sm" data-preview-footer="">
      {footer.length > 0 && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(8rem,1fr))] gap-3">
          {footer.map((group) => (
            <div className="space-y-1" key={`${group.position}-${group.label}`}>
              <p className="font-medium text-foreground">{group.label}</p>
              <ul className="space-y-0.5 text-xs text-muted-foreground">
                {group.items.map((item) => (
                  <li key={`${item.href}-${item.label}`}>{item.label}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      {copyright.length > 0 && <p className="text-xs text-muted-foreground">{copyright}</p>}
    </footer>
  );
}

function PreviewArtwork({
  artwork,
  emptyMessage,
}: {
  artwork: MarketingSettings["artwork"];
  emptyMessage: string;
}) {
  if (!artwork) return <p className="text-muted-foreground">{emptyMessage}</p>;
  const artworkSrc = artwork.src.startsWith("/") ? new URL(artwork.src, __PUBLIC_SITE_ORIGIN__).href : artwork.src;
  return (
    <img
      alt={artwork.alt}
      className="max-h-40 max-w-full object-contain"
      referrerPolicy="no-referrer"
      src={artworkSrc}
    />
  );
}

export function MarketingPreview({ uiLabels, settings }: { uiLabels: UiLabels; settings: ProductSettings }) {
  const [width, setWidth] = useState<PreviewWidth>(1280);
  const [theme, setTheme] = useState<PreviewTheme>("light");
  const marketing = resolvedMarketing(settings);
  return (
    <section aria-labelledby="staff-marketing-preview" className="mt-4 space-y-3 border-t border-border pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="staff-marketing-preview" className="font-medium">
          {uiLabels.staffConsoleMarketingPreviewHeading}
        </h3>
        <span className="text-xs text-muted-foreground">{formatPreviewMeta(width, theme)}</span>
      </div>
      <PreviewControls onThemeChange={setTheme} onWidthChange={setWidth} theme={theme} width={width} />
      <div className="overflow-x-auto rounded-md border border-border bg-surface-sunken p-3">
        <div
          className="mx-auto space-y-4 rounded-md border border-border bg-background p-4 text-foreground"
          data-preview-theme={theme}
          data-preview-width={String(width)}
          data-theme={theme}
          style={{ width: `${width}px`, maxWidth: "100%", colorScheme: theme }}
        >
          <PreviewHeader header={marketing.header} />
          <PreviewArtwork artwork={marketing.artwork} emptyMessage={uiLabels.staffConsoleNoArtworkMessage} />
          <PreviewSections sections={marketing.sections} />
          <PreviewSettingsList marketing={marketing} uiLabels={uiLabels} />
          <PreviewFooter copyright={marketing.copyright} footer={marketing.footer} />
        </div>
      </div>
    </section>
  );
}
