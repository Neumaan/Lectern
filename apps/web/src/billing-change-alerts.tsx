import {
  formatCopy,
  formatCurrency,
  formatDateTime,
  formatNumber,
  type PublicCopy,
  type PublicLocalization,
} from "@acme/config";
import { Alert, Button, Card, CardContent, Spinner } from "@acme/ui";
import { useId } from "react";
import {
  intervalLabel,
  usdLocalization,
  type BillingChangeOption,
  type UpgradeRefusal,
} from "./billing-change-shared.tsx";

function ActionRequiredAlert({ copy, actionUrl }: { copy: PublicCopy; actionUrl: string }) {
  return (
    <Alert className="mt-4" title={copy.billingUpgradeActionRequiredHeading}>
      <p>{copy.billingUpgradeActionRequiredMessage}</p>
      <p className="mt-2">
        <a className="font-medium text-link underline" href={actionUrl}>
          {copy.billingUpgradeActionRequiredLinkLabel}
        </a>
      </p>
    </Alert>
  );
}

type UpgradeStatusAlertsProps = {
  copy: PublicCopy;
  localization: PublicLocalization;
  blocker: UpgradeRefusal | undefined;
  refusal: UpgradeRefusal | undefined;
  refusalMap: Readonly<Record<UpgradeRefusal, keyof PublicCopy>>;
  error: string | undefined;
  actionUrl: string | undefined;
  success: { credits: number; date: string; template: string } | undefined;
  loadingPreview: boolean;
  loadingLabel: string;
};

export function UpgradeStatusAlerts(props: UpgradeStatusAlertsProps) {
  const { copy, localization, blocker, refusal, refusalMap, error, actionUrl, success } = props;
  return (
    <>
      {blocker !== undefined && <Alert className="mt-4" title={copy[refusalMap[blocker]]} variant="destructive" />}
      {refusal !== undefined && <Alert className="mt-4" title={copy[refusalMap[refusal]]} variant="destructive" />}
      {error !== undefined && <Alert className="mt-4" title={error} variant="destructive" />}
      {actionUrl !== undefined && <ActionRequiredAlert actionUrl={actionUrl} copy={copy} />}
      {success !== undefined && (
        <Alert
          className="mt-4"
          title={formatCopy(success.template, {
            credits: formatNumber(success.credits, localization),
            date: formatDateTime(success.date, localization),
          })}
        />
      )}
      {props.loadingPreview && (
        <output className="mt-4 flex items-center gap-2 text-sm">
          <Spinner />
          <span>{props.loadingLabel}</span>
        </output>
      )}
    </>
  );
}

type PreviewDetail = { label: string; value: string; className?: string; valueClassName?: string };

function PreviewDetailRow({ detail }: { detail: PreviewDetail }) {
  return (
    <div className={detail.className}>
      <dt className="text-sm text-muted-foreground">{detail.label}</dt>
      <dd className={detail.valueClassName ?? "text-sm font-medium tabular-nums"}>{detail.value}</dd>
    </div>
  );
}

type UpgradePreviewCardProps = {
  option: BillingChangeOption;
  copy: PublicCopy;
  localization: PublicLocalization;
  chargeCents: number;
  taxCents: number;
  totalCents: number;
  taxIncluded: boolean;
  keptCredits: number;
  addedCredits: number;
  totalCreditsAfter: number;
  renewalDate: string;
  chargeLabel: string;
  addedCreditsLabel: string;
  renewalDateLabel: string;
  nextMonthCredits?: number | undefined;
  confirming: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

function buildPreviewDetails(props: UpgradePreviewCardProps, usd: PublicLocalization): PreviewDetail[] {
  const { copy, localization } = props;
  const taxNote = props.taxIncluded ? copy.taxIncludedLabel : copy.plusTaxLabel;
  const details: PreviewDetail[] = [
    { label: props.chargeLabel, value: `${formatCurrency(props.chargeCents, usd)} ${taxNote}` },
    { label: copy.billingUpgradeTaxLabel, value: formatCurrency(props.taxCents, usd) },
    {
      label: copy.billingUpgradeTotalChargeLabel,
      value: formatCurrency(props.totalCents, usd),
      valueClassName: "text-base font-semibold tabular-nums",
    },
    {
      label: props.renewalDateLabel,
      value: formatDateTime(props.renewalDate, localization),
      valueClassName: "text-sm font-medium",
    },
    { label: copy.billingUpgradeKeptCreditsLabel, value: formatNumber(props.keptCredits, localization) },
    { label: props.addedCreditsLabel, value: formatNumber(props.addedCredits, localization) },
    {
      label: copy.billingUpgradeTotalCreditsLabel,
      value: formatNumber(props.totalCreditsAfter, localization),
      className: props.nextMonthCredits === undefined ? "sm:col-span-2" : "",
      valueClassName: "text-base font-semibold tabular-nums",
    },
  ];
  if (props.nextMonthCredits !== undefined) {
    details.push({
      label: copy.billingAnnualUpgradeNextMonthCreditsLabel,
      value: formatNumber(props.nextMonthCredits, localization),
    });
  }
  return details;
}

function PreviewCardActions(props: {
  copy: PublicCopy;
  refundRuleId: string;
  confirming: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { copy, refundRuleId, confirming, onConfirm, onCancel } = props;
  return (
    <div className="mt-4 flex flex-wrap gap-3">
      <Button
        aria-describedby={refundRuleId}
        disabled={confirming}
        focusableWhenDisabled
        onClick={onConfirm}
        type="button"
      >
        {confirming ? copy.billingUpgradeConfirmPendingLabel : copy.billingUpgradeConfirmActionLabel}
      </Button>
      <Button disabled={confirming} onClick={onCancel} type="button" variant="outline">
        {copy.billingUpgradeCancelActionLabel}
      </Button>
    </div>
  );
}

export function UpgradePreviewCard(props: UpgradePreviewCardProps) {
  const refundRuleId = useId();
  const { option, copy, localization, confirming, onConfirm, onCancel } = props;
  const interval = intervalLabel(copy, option.intervalMonths, localization);
  const heading = formatCopy(copy.billingUpgradeConfirmHeading, { plan: option.planLabel, interval });
  const details = buildPreviewDetails(props, usdLocalization(localization));
  return (
    <section aria-label={heading} className="mt-4">
      <Card>
        <CardContent>
          <h3 className="text-lg font-semibold text-foreground">{heading}</h3>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            {details.map((detail) => (
              <PreviewDetailRow detail={detail} key={detail.label} />
            ))}
          </dl>
          <p className="mt-4 text-sm text-muted-foreground" id={refundRuleId}>
            {copy.billingRefundRule}
          </p>
          <PreviewCardActions
            confirming={confirming}
            copy={copy}
            onCancel={onCancel}
            onConfirm={onConfirm}
            refundRuleId={refundRuleId}
          />
        </CardContent>
      </Card>
    </section>
  );
}
