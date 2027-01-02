import {
  formatCopy,
  marketingSettingsFor,
  type ProductSettings,
  type PublicCopy,
  type UiLabels,
} from "@acme/config";
import { Alert, Badge } from "@acme/ui";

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

export function MarketingPreview({ uiLabels, settings }: { uiLabels: UiLabels; settings: ProductSettings }) {
  const { artwork, motionPreset, defaultBillingInterval } = marketingSettingsFor(settings);
  const moving = motionPreset === "story";
  const artworkSrc = artwork?.src.startsWith("/")
    ? new URL(artwork.src, __PUBLIC_SITE_ORIGIN__).href
    : artwork?.src;
  return (
    <section aria-labelledby="staff-marketing-preview" className="mt-4 space-y-2 border-t border-border pt-3">
      <h3 id="staff-marketing-preview" className="font-medium">
        {uiLabels.staffConsoleMarketingPreviewHeading}
      </h3>
      {artwork ? (
        <img
          alt={artwork.alt}
          className="max-h-40 max-w-full object-contain"
          referrerPolicy="no-referrer"
          src={artworkSrc}
        />
      ) : (
        <p className="text-muted-foreground">{uiLabels.staffConsoleNoArtworkMessage}</p>
      )}
      <dl className="grid max-w-xs grid-cols-2 gap-2">
        <dt>{uiLabels.staffConsoleMotionPresetLabel}</dt>
        <dd className="flex items-center gap-2">
          <span aria-hidden="true" className={moving ? "inline-block motion-safe:animate-pulse" : "inline-block"}>
            ●
          </span>
          <span>{moving ? uiLabels.staffConsoleMotionStoryLabel : uiLabels.staffConsoleMotionStillLabel}</span>
        </dd>
        <dt>{uiLabels.staffConsoleDefaultIntervalLabel}</dt>
        <dd>
          {defaultBillingInterval === "annual"
            ? uiLabels.staffConsoleIntervalAnnualLabel
            : uiLabels.staffConsoleIntervalMonthlyLabel}
        </dd>
      </dl>
    </section>
  );
}
