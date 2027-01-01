import { marketingSettingsFor, type ProductSettings, type PublicCopy } from "@acme/config";

declare const __PUBLIC_SITE_ORIGIN__: string;

export function MarketingPreview({ copy, settings }: { copy: PublicCopy; settings: ProductSettings }) {
  const { artwork, motionPreset, defaultBillingInterval } = marketingSettingsFor(settings);
  const moving = motionPreset === "story";
  const artworkSrc = artwork?.src.startsWith("/")
    ? new URL(artwork.src, __PUBLIC_SITE_ORIGIN__).href
    : artwork?.src;
  return (
    <section aria-labelledby="staff-marketing-preview" className="mt-4 space-y-2 border-t border-border pt-3">
      <h3 id="staff-marketing-preview" className="font-medium">
        {copy.staffConsoleMarketingPreviewHeading}
      </h3>
      {artwork ? (
        <img
          alt={artwork.alt}
          className="max-h-40 max-w-full object-contain"
          referrerPolicy="no-referrer"
          src={artworkSrc}
        />
      ) : (
        <p className="text-muted-foreground">{copy.staffConsoleNoArtworkMessage}</p>
      )}
      <dl className="grid max-w-xs grid-cols-2 gap-2">
        <dt>{copy.staffConsoleMotionPresetLabel}</dt>
        <dd className="flex items-center gap-2">
          <span aria-hidden="true" className={moving ? "inline-block motion-safe:animate-pulse" : "inline-block"}>
            ●
          </span>
          <span>{moving ? copy.staffConsoleMotionStoryLabel : copy.staffConsoleMotionStillLabel}</span>
        </dd>
        <dt>{copy.staffConsoleDefaultIntervalLabel}</dt>
        <dd>
          {defaultBillingInterval === "annual"
            ? copy.staffConsoleIntervalAnnualLabel
            : copy.staffConsoleIntervalMonthlyLabel}
        </dd>
      </dl>
    </section>
  );
}
