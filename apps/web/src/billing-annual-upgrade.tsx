import {
  defaultPublicContent,
  formatCopy,
  formatDateTime,
  formatNumber,
  type PublicCopy,
  type PublicLocalization,
} from "@acme/config";
import { Button, Card, CardContent } from "@acme/ui";
import { useState } from "react";
import {
  annualUpgradeRefusalMessageKey,
  collectPlanOptions,
  getUpgradeBlocker,
  type BillingCatalogPlan,
  type BillingChangeOption,
  type BillingSubscriptionState,
  type UpgradeRefusal,
} from "./billing-change-shared.tsx";
import { UpgradePanelSection } from "./billing-change-views.tsx";
import { useUpgradeFlow } from "./billing-upgrade-flow.ts";

export type AnnualUpgradePreviewResult =
  | {
      status: "ok";
      chargeCents: number;
      taxCents: number;
      totalCents: number;
      currency: "USD";
      taxIncluded: boolean;
      keptCredits: number;
      addedCredits: number;
      totalCreditsAfter: number;
      nextMonthCredits: number;
      renewalDate: string;
    }
  | {
      status: "below_minimum";
      offerAtRenewal: true;
      renewalDate: string;
      keptCredits: number;
      nextMonthCredits: number;
    }
  | { status: "refused"; reason: UpgradeRefusal };

export type AnnualUpgradeStartResult =
  | {
      status: "ok";
      renewalDate: string;
      addedCredits: number;
      totalCreditsAfter: number;
      nextMonthCredits: number;
    }
  | { status: "action_required"; url: string }
  | { status: "refused"; reason: UpgradeRefusal };

/** Filters visible catalog prices to higher-credit annual upgrade options. */
export function annualUpgradeOptions(
  current: Pick<BillingSubscriptionState, "planKey" | "intervalMonths" | "monthlyCredits">,
  plans: readonly BillingCatalogPlan[],
): BillingChangeOption[] {
  if (current.intervalMonths <= 1) return [];
  return collectPlanOptions(
    plans,
    (plan, price) =>
      plan.monthlyCredits > current.monthlyCredits && price.intervalMonths === current.intervalMonths,
  );
}

type BillingAnnualUpgradeProps = {
  subscription: BillingSubscriptionState;
  options: readonly BillingChangeOption[];
  salesOpen: boolean;
  localization: PublicLocalization;
  copy?: PublicCopy | undefined;
  onPreview: (choice: { planKey: string; intervalMonths: number }) => Promise<AnnualUpgradePreviewResult>;
  onConfirm: (choice: {
    requestKey: string;
    planKey: string;
    intervalMonths: number;
  }) => Promise<AnnualUpgradeStartResult>;
  onScheduleAtRenewal?: ((choice: { planKey: string; intervalMonths: number }) => void) | undefined;
  onRedirect?: ((url: string) => void) | undefined;
  onUpgraded?: ((result: Extract<AnnualUpgradeStartResult, { status: "ok" }>) => void) | undefined;
};

type ReviewPreview = Extract<AnnualUpgradePreviewResult, { status: "ok" }>;
type BelowMinimumPreview = Extract<AnnualUpgradePreviewResult, { status: "below_minimum" }>;
type AnnualUpgradeSuccess = Extract<AnnualUpgradeStartResult, { status: "ok" }>;

type BelowMinimumCardProps = {
  option: BillingChangeOption;
  preview: BelowMinimumPreview;
  copy: PublicCopy;
  localization: PublicLocalization;
  onScheduleAtRenewal: ((choice: { planKey: string; intervalMonths: number }) => void) | undefined;
  onCancel: () => void;
};

function BelowMinimumCredits(props: {
  copy: PublicCopy;
  localization: PublicLocalization;
  keptCredits: number;
  nextMonthCredits: number;
}) {
  const { copy, localization, keptCredits, nextMonthCredits } = props;
  return (
    <dl className="mt-4 grid gap-3 sm:grid-cols-2">
      <div>
        <dt className="text-sm text-muted-foreground">{copy.billingUpgradeKeptCreditsLabel}</dt>
        <dd className="text-sm font-medium tabular-nums">{formatNumber(keptCredits, localization)}</dd>
      </div>
      <div>
        <dt className="text-sm text-muted-foreground">{copy.billingAnnualUpgradeNextMonthCreditsLabel}</dt>
        <dd className="text-sm font-medium tabular-nums">{formatNumber(nextMonthCredits, localization)}</dd>
      </div>
    </dl>
  );
}

function BelowMinimumCard(props: BelowMinimumCardProps) {
  const { option, preview, copy, localization, onScheduleAtRenewal, onCancel } = props;
  const renewalDate = formatDateTime(preview.renewalDate, localization);
  const schedule = () => onScheduleAtRenewal?.({ planKey: option.planKey, intervalMonths: option.intervalMonths });
  return (
    <section aria-label={copy.billingAnnualUpgradeBelowMinimumHeading} className="mt-4">
      <Card>
        <CardContent>
          <h3 className="text-lg font-semibold text-foreground">{copy.billingAnnualUpgradeBelowMinimumHeading}</h3>
          <p className="mt-2 text-sm text-foreground">
            {formatCopy(copy.billingAnnualUpgradeBelowMinimumBody, { date: renewalDate })}
          </p>
          <BelowMinimumCredits
            copy={copy}
            keptCredits={preview.keptCredits}
            localization={localization}
            nextMonthCredits={preview.nextMonthCredits}
          />
          <div className="mt-4 flex flex-wrap gap-3">
            {onScheduleAtRenewal !== undefined && (
              <Button onClick={schedule} type="button">
                {copy.billingAnnualUpgradeScheduleAtRenewalLabel}
              </Button>
            )}
            <Button onClick={onCancel} type="button" variant="outline">
              {copy.billingUpgradeCancelActionLabel}
            </Button>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}

function classifyAnnualPreview(result: AnnualUpgradePreviewResult) {
  if (result.status === "refused") return { kind: "refused" as const, reason: result.reason };
  if (result.status === "below_minimum") return { kind: "other" as const };
  return { kind: "preview" as const, preview: result };
}

function annualLabels(copy: PublicCopy) {
  return {
    heading: copy.billingAnnualUpgradeHeading,
    intro: copy.billingAnnualUpgradeIntro,
    loadingLabel: copy.billingAnnualUpgradeLoadingPreviewLabel,
    refusalMap: annualUpgradeRefusalMessageKey,
    preview: {
      addedCreditsLabel: copy.billingAnnualUpgradeAddedCreditsLabel,
      chargeLabel: copy.billingAnnualUpgradeChargeLabel,
      renewalDateLabel: copy.billingAnnualUpgradeRenewalDateLabel,
    },
  };
}

function useAnnualUpgradeFlow(props: BillingAnnualUpgradeProps, copy: PublicCopy) {
  const [belowMinimum, setBelowMinimum] = useState<BelowMinimumPreview | undefined>(undefined);
  const flow = useUpgradeFlow<AnnualUpgradePreviewResult, ReviewPreview, AnnualUpgradeSuccess>({
    errorMessage: copy.billingUpgradeErrorMessage,
    onPreview: props.onPreview,
    onConfirm: props.onConfirm,
    onRedirect: props.onRedirect ?? ((url) => window.location.assign(url)),
    onUpgraded: props.onUpgraded,
    onClearExtra: () => setBelowMinimum(undefined),
    classifyPreview: classifyAnnualPreview,
    onOtherPreview: (result) => {
      if (result.status === "below_minimum") setBelowMinimum(result);
    },
  });
  return { flow, belowMinimum };
}

/** Accessible prorated upgrade panel for active annual subscribers. */
export function BillingAnnualUpgradePanel(props: BillingAnnualUpgradeProps) {
  const { subscription, options, salesOpen, localization, copy = defaultPublicContent.copy } = props;
  const { flow, belowMinimum } = useAnnualUpgradeFlow(props, copy);
  if (subscription.intervalMonths <= 1 || options.length === 0) return null;
  const blocker = getUpgradeBlocker(salesOpen, subscription.state);
  const done = flow.completed;
  const success = done && {
    credits: done.totalCreditsAfter,
    date: done.renewalDate,
    template: copy.billingAnnualUpgradeSuccessMessage,
  };
  return (
    <UpgradePanelSection
      blocker={blocker}
      copy={copy}
      flow={flow}
      labels={annualLabels(copy)}
      localization={localization}
      options={options}
      preview={flow.preview}
      success={success}
    >
      {flow.selected && belowMinimum && (
        <BelowMinimumCard
          copy={copy}
          localization={localization}
          onCancel={flow.cancelSelection}
          onScheduleAtRenewal={props.onScheduleAtRenewal}
          option={flow.selected}
          preview={belowMinimum}
        />
      )}
    </UpgradePanelSection>
  );
}
