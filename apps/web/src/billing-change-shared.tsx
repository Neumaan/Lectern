import { formatCopy, formatNumber, type PublicCopy, type PublicLocalization } from "@acme/config";

export type UpgradeRefusal =
  | "sales_closed"
  | "not_available"
  | "no_subscription"
  | "ended"
  | "in_grace"
  | "cancellation_set"
  | "not_upgrade"
  | "payment_failed";

export type RenewalChangeRefusal =
  | "unavailable"
  | "not_available"
  | "no_subscription"
  | "ended"
  | "in_grace"
  | "cancellation_set"
  | "same_plan"
  | "not_renewal_change";

export type BillingSubscriptionState = {
  state: "active" | "ending" | "grace" | "ended";
  planKey: string;
  intervalMonths: number;
  monthlyCredits: number;
};

export type BillingCatalogPlan = {
  key: string;
  label: string;
  monthlyCredits: number;
  prices: readonly { intervalMonths: number; usdCents: number; taxIncluded: boolean; forSale: boolean }[];
};

export type BillingChangeOption = {
  planKey: string;
  planLabel: string;
  intervalMonths: number;
  usdCents: number;
  taxIncluded: boolean;
  monthlyCredits: number;
  forSale: boolean;
};

export const upgradeRefusalMessageKey = {
  sales_closed: "billingUpgradeSalesClosedMessage",
  in_grace: "billingUpgradeGraceBlockedMessage",
  cancellation_set: "billingUpgradeCancellationBlockedMessage",
  payment_failed: "billingUpgradePaymentFailedMessage",
  not_available: "billingUpgradeNotAvailableMessage",
  not_upgrade: "billingUpgradeNotUpgradeMessage",
  no_subscription: "billingUpgradeNoSubscriptionMessage",
  ended: "billingUpgradeEndedMessage",
} as const satisfies Record<UpgradeRefusal, keyof PublicCopy>;

export const annualUpgradeRefusalMessageKey = {
  ...upgradeRefusalMessageKey,
  payment_failed: "billingAnnualUpgradePaymentFailedMessage",
  no_subscription: "billingAnnualUpgradeNoSubscriptionMessage",
} as const satisfies Record<UpgradeRefusal, keyof PublicCopy>;

export const renewalChangeRefusalMessageKey = {
  unavailable: "billingRenewalChangeUnavailableMessage",
  not_available: "billingRenewalChangeNotAvailableMessage",
  no_subscription: "billingRenewalChangeNoSubscriptionMessage",
  ended: "billingUpgradeEndedMessage",
  in_grace: "billingRenewalChangeGraceBlockedMessage",
  cancellation_set: "billingRenewalChangeCancellationBlockedMessage",
  same_plan: "billingRenewalChangeSamePlanMessage",
  not_renewal_change: "billingRenewalChangeNotRenewalChangeMessage",
} as const satisfies Record<RenewalChangeRefusal, keyof PublicCopy>;

export function intervalLabel(copy: PublicCopy, months: number, localization: PublicLocalization): string {
  if (months === 1) return copy.billingMonthlyLabel;
  if (months === 12) return copy.billingAnnualLabel;
  return formatCopy(copy.billingIntervalLabel, { months: formatNumber(months, localization) });
}

export function planOptionKey(option: Pick<BillingChangeOption, "planKey" | "intervalMonths">): string {
  return `${option.planKey}:${option.intervalMonths}`;
}

export function usdLocalization(localization: PublicLocalization): PublicLocalization {
  return { ...localization, currency: "USD" };
}

export function getUpgradeBlocker(
  salesOpen: boolean,
  state: BillingSubscriptionState["state"],
): UpgradeRefusal | undefined {
  if (!salesOpen) return "sales_closed";
  if (state === "grace") return "in_grace";
  if (state === "ending") return "cancellation_set";
  if (state === "ended") return "ended";
  return undefined;
}

export function collectPlanOptions(
  plans: readonly BillingCatalogPlan[],
  include: (plan: BillingCatalogPlan, price: BillingCatalogPlan["prices"][number]) => boolean,
): BillingChangeOption[] {
  const options: BillingChangeOption[] = [];
  for (const plan of plans) {
    for (const price of plan.prices) {
      if (!include(plan, price)) continue;
      options.push({
        planKey: plan.key,
        planLabel: plan.label,
        intervalMonths: price.intervalMonths,
        usdCents: price.usdCents,
        taxIncluded: price.taxIncluded,
        monthlyCredits: plan.monthlyCredits,
        forSale: price.forSale,
      });
    }
  }
  return options;
}

export function getOrCreateRequestKey(
  requestKeys: Map<string, string>,
  option: BillingChangeOption,
): { key: string; requestKey: string } {
  const key = planOptionKey(option);
  const requestKey = requestKeys.get(key) ?? crypto.randomUUID();
  requestKeys.set(key, requestKey);
  return { key, requestKey };
}

export type SubmitUpgradeChoiceInput<TSuccess extends { status: "ok" }> = {
  requestKeys: Map<string, string>;
  option: BillingChangeOption;
  onConfirm: (choice: {
    requestKey: string;
    planKey: string;
    intervalMonths: number;
  }) => Promise<
    TSuccess | { status: "action_required"; url: string } | { status: "refused"; reason: UpgradeRefusal }
  >;
  onRedirect: (url: string) => void;
  onActionRequired: (url: string) => void;
  onRefused: (reason: UpgradeRefusal) => void;
  onCompleted: (result: TSuccess) => void;
  onError: () => void;
};

export async function submitUpgradeChoice<TSuccess extends { status: "ok" }>(
  input: SubmitUpgradeChoiceInput<TSuccess>,
): Promise<void> {
  const { key, requestKey } = getOrCreateRequestKey(input.requestKeys, input.option);
  try {
    const result = await input.onConfirm({
      requestKey,
      planKey: input.option.planKey,
      intervalMonths: input.option.intervalMonths,
    });
    if (result.status === "action_required") {
      input.onActionRequired(result.url);
      input.onRedirect(result.url);
      return;
    }
    input.requestKeys.delete(key);
    if (result.status === "refused") {
      input.onRefused(result.reason);
      return;
    }
    input.onCompleted(result);
  } catch {
    input.onError();
  }
}
