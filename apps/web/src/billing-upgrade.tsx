import { defaultPublicContent, type PublicCopy, type PublicLocalization } from "@acme/config";
import {
  collectPlanOptions,
  getUpgradeBlocker,
  upgradeRefusalMessageKey,
  type BillingCatalogPlan,
  type BillingChangeOption,
  type BillingSubscriptionState,
  type UpgradeRefusal,
} from "./billing-change-shared.tsx";
import { UpgradePanelSection } from "./billing-change-views.tsx";
import { useUpgradeFlow } from "./billing-upgrade-flow.ts";

export type UpgradePreviewResult =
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
      newRenewalDate: string;
    }
  | { status: "refused"; reason: UpgradeRefusal };

export type UpgradeStartResult =
  | { status: "ok"; newRenewalDate: string; addedCredits: number; totalCreditsAfter: number }
  | { status: "action_required"; url: string }
  | { status: "refused"; reason: UpgradeRefusal };

/** Filters visible catalog prices to monthly upgrades: higher monthly plans and same-or-higher annual plans. */
export function monthlyUpgradeOptions(
  current: Pick<BillingSubscriptionState, "planKey" | "intervalMonths" | "monthlyCredits">,
  plans: readonly BillingCatalogPlan[],
): BillingChangeOption[] {
  if (current.intervalMonths !== 1) return [];
  return collectPlanOptions(plans, (plan, price) => {
    const same = plan.key === current.planKey && price.intervalMonths === current.intervalMonths;
    if (same || price.intervalMonths < current.intervalMonths) return false;
    const moreCredits = plan.monthlyCredits > current.monthlyCredits;
    const samePlanToAnnual = plan.key === current.planKey && price.intervalMonths > 1;
    return moreCredits || samePlanToAnnual;
  });
}

type BillingUpgradeProps = {
  subscription: BillingSubscriptionState;
  options: readonly BillingChangeOption[];
  salesOpen: boolean;
  localization: PublicLocalization;
  copy?: PublicCopy | undefined;
  onPreview: (choice: { planKey: string; intervalMonths: number }) => Promise<UpgradePreviewResult>;
  onConfirm: (choice: {
    requestKey: string;
    planKey: string;
    intervalMonths: number;
  }) => Promise<UpgradeStartResult>;
  onRedirect?: ((url: string) => void) | undefined;
  onUpgraded?: ((result: Extract<UpgradeStartResult, { status: "ok" }>) => void) | undefined;
};

type ReviewPreview = Extract<UpgradePreviewResult, { status: "ok" }>;
type UpgradeSuccess = Extract<UpgradeStartResult, { status: "ok" }>;

function classifyMonthlyPreview(result: UpgradePreviewResult) {
  return result.status === "refused"
    ? { kind: "refused" as const, reason: result.reason }
    : { kind: "preview" as const, preview: result };
}

function monthlyLabels(copy: PublicCopy) {
  return {
    heading: copy.billingUpgradeHeading,
    intro: copy.billingUpgradeIntro,
    loadingLabel: copy.billingUpgradeLoadingPreviewLabel,
    refusalMap: upgradeRefusalMessageKey,
    preview: {
      addedCreditsLabel: copy.billingUpgradeAddedCreditsLabel,
      chargeLabel: copy.billingUpgradeChargeLabel,
      renewalDateLabel: copy.billingUpgradeNewRenewalDateLabel,
    },
  };
}

/** Accessible immediate-upgrade panel for active monthly subscribers. */
export function BillingUpgradePanel(props: BillingUpgradeProps) {
  const { subscription, options, salesOpen, localization, copy = defaultPublicContent.copy } = props;
  const flow = useUpgradeFlow<UpgradePreviewResult, ReviewPreview, UpgradeSuccess>({
    errorMessage: copy.billingUpgradeErrorMessage,
    onPreview: props.onPreview,
    onConfirm: props.onConfirm,
    onRedirect: props.onRedirect ?? ((url) => window.location.assign(url)),
    onUpgraded: props.onUpgraded,
    classifyPreview: classifyMonthlyPreview,
  });
  if (subscription.intervalMonths !== 1 || options.length === 0) return null;
  const blocker = getUpgradeBlocker(salesOpen, subscription.state);
  const done = flow.completed;
  const success = done && {
    credits: done.totalCreditsAfter,
    date: done.newRenewalDate,
    template: copy.billingUpgradeSuccessMessage,
  };
  const preview = flow.preview && { ...flow.preview, renewalDate: flow.preview.newRenewalDate };
  return (
    <UpgradePanelSection
      blocker={blocker}
      copy={copy}
      flow={flow}
      labels={monthlyLabels(copy)}
      localization={localization}
      options={options}
      preview={preview}
      success={success}
    />
  );
}
