import type { PrivateAccountClient } from "@acme/api-contract";
import {
  formatCopy,
  formatCurrency,
  formatDateTime,
  formatNumber,
  type PublicCopy,
  type PublicLocalization,
} from "@acme/config";
import { Alert, Button, Card, CardContent } from "@acme/ui";
import { useId, useState } from "react";
import type { Checkout } from "./billing-checkout.tsx";

type Overview = Awaited<ReturnType<PrivateAccountClient["billing"]["overview"]>>;
type Pack = Overview["packs"][number];
type Credits = NonNullable<Overview["credits"]>;
type OfferProps = {
  copy: PublicCopy;
  localization: PublicLocalization;
  checkout: Checkout;
  salesOpen: boolean;
  refundRuleId: string;
};

const dayMs = 86_400_000;

export function CreditsNotice({
  credits,
  copy,
  localization,
}: {
  credits: Credits;
  copy: PublicCopy;
  localization: PublicLocalization;
}) {
  if (credits.available <= 0) return null;
  const formatted = formatNumber(credits.available, localization);
  const title = credits.usable
    ? formatCopy(copy.billingCreditsAvailableMessage, { credits: formatted })
    : formatCopy(copy.billingCreditsUnusableMessage, { credits: formatted });
  return <Alert className="mb-6" title={title} />;
}

function PackBuyAction({
  pack,
  hasPaidAccess,
  priceId,
  expiryId,
  ...offers
}: OfferProps & { pack: Pack; hasPaidAccess: boolean; priceId: string; expiryId: string }) {
  const { copy, checkout, salesOpen, refundRuleId } = offers;
  if (!salesOpen) return null;
  if (!hasPaidAccess) {
    return <p className="mt-4 text-sm text-muted-foreground">{copy.billingPaidAccessRequiredMessage}</p>;
  }
  if (!pack.forSale) {
    return <p className="mt-4 text-sm text-muted-foreground">{copy.billingNotForSaleMessage}</p>;
  }
  const isOpening = checkout.opening?.kind === "pack" && checkout.opening.packKey === pack.key;
  return (
    <div className="mt-4">
      <Button
        aria-describedby={`${priceId} ${expiryId} ${refundRuleId}`}
        className="h-auto min-h-9 w-full whitespace-normal"
        disabled={checkout.opening !== undefined}
        focusableWhenDisabled
        onClick={() => checkout.start({ kind: "pack", packKey: pack.key })}
        type="button"
      >
        {isOpening ? copy.billingCheckoutPending : formatCopy(copy.billingPackBuyLabel, { pack: pack.label })}
      </Button>
    </div>
  );
}

function PackCard({
  pack,
  hasPaidAccess,
  nowMs,
  ...offers
}: OfferProps & { pack: Pack; hasPaidAccess: boolean; nowMs: number }) {
  const { copy, localization } = offers;
  const priceId = useId();
  const expiryId = useId();
  const usd = { ...localization, currency: "USD" };
  const expiryDate = formatDateTime(new Date(nowMs + pack.validDays * dayMs).toISOString(), localization);
  return (
    <Card className="h-full">
      <CardContent>
        <h3 className="text-xl font-semibold text-foreground">{pack.label}</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {formatCopy(copy.billingPackCredits, { credits: formatNumber(pack.credits, localization) })}
        </p>
        <p className="mt-2 text-sm" id={priceId}>
          <span className="text-xl font-semibold tabular-nums">{formatCurrency(pack.usdCents, usd)}</span>{" "}
          {pack.taxIncluded ? copy.taxIncludedLabel : copy.plusTaxLabel}
        </p>
        <p className="mt-1 text-sm text-muted-foreground" id={expiryId}>
          {formatCopy(copy.billingPackExpiry, { date: expiryDate })}
        </p>
        <PackBuyAction
          {...offers}
          expiryId={expiryId}
          hasPaidAccess={hasPaidAccess}
          pack={pack}
          priceId={priceId}
        />
      </CardContent>
    </Card>
  );
}

export function CreditPacksSection({
  packs,
  hasPaidAccess,
  showRefundRule,
  ...offers
}: OfferProps & { packs: Pack[]; hasPaidAccess: boolean; showRefundRule: boolean }) {
  const [nowMs] = useState(() => Date.now());
  if (packs.length === 0) return null;
  const { copy, refundRuleId } = offers;
  return (
    <section aria-labelledby="billing-packs-heading" className="mt-8">
      <h2 className="text-xl font-semibold text-foreground" id="billing-packs-heading">
        {copy.billingPacksHeading}
      </h2>
      {showRefundRule && (
        <p className="mt-2 text-sm" id={refundRuleId}>
          {copy.billingRefundRule}
        </p>
      )}
      <ul className="my-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {packs.map((pack) => (
          <li className="min-w-0 wrap-anywhere" key={pack.key}>
            <PackCard {...offers} hasPaidAccess={hasPaidAccess} nowMs={nowMs} pack={pack} />
          </li>
        ))}
      </ul>
    </section>
  );
}
