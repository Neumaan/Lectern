import type { PrivateAccountClient } from "@acme/api-contract";
import {
  formatCurrency,
  formatCopy,
  formatNumber,
  type OnboardingCopy,
  type PublicCopy,
  type PublicLocalization,
  type RememberedChoices,
} from "@acme/config";
import { Alert, Button } from "@acme/ui";
import { useId, useState } from "react";
import { CheckoutProblem, useCheckout } from "./billing-checkout.tsx";

type Overview = Awaited<ReturnType<PrivateAccountClient["billing"]["overview"]>>;
type Plan = Overview["plans"][number];
type OfferPrice = Plan["prices"][number];
type Price = NonNullable<RememberedChoices["originalPrice"]>;
type Props = {
  overview: Overview;
  remembered: RememberedChoices;
  copy: PublicCopy;
  labels: OnboardingCopy;
  localization: PublicLocalization;
};

function hasTermsChanged(input: {
  remembered: RememberedChoices;
  planKey: string;
  intervalMonths: number;
  plan: Plan | undefined;
  price: OfferPrice | undefined;
}): boolean {
  const { remembered, planKey, intervalMonths, plan, price } = input;
  const original = remembered.originalPrice;
  const interval = intervalMonths === 12 ? "annual" : "monthly";
  if (!original || !plan || !price) return false;
  if (remembered.choices.plan !== planKey || remembered.choices.interval !== interval) return false;
  return (
    original.usdCents !== price.usdCents ||
    original.taxIncluded !== price.taxIncluded ||
    original.monthlyCredits !== plan.monthlyCredits
  );
}

function canStartCheckout(input: {
  salesOpen: boolean;
  price: OfferPrice | undefined;
  changed: boolean;
  accepted: boolean;
  remembered: RememberedChoices;
  opening: boolean;
}): boolean {
  const { salesOpen, price, changed, accepted, remembered, opening } = input;
  const unavailable = remembered.unavailable.includes("template") || remembered.unavailable.includes("example");
  return salesOpen && price?.forSale === true && (!changed || accepted) && !unavailable && !opening;
}

function toCurrentPrice(plan: Plan | undefined, price: OfferPrice | undefined): Price | undefined {
  return plan && price ? { ...price, monthlyCredits: plan.monthlyCredits } : undefined;
}

function Terms({
  price,
  copy,
  localization,
}: {
  price: Price;
  copy: PublicCopy;
  localization: PublicLocalization;
}) {
  return (
    <>
      {formatCurrency(price.usdCents, { ...localization, currency: "USD" })}
      {" · "}
      {price.taxIncluded ? copy.taxIncludedLabel : copy.plusTaxLabel}
      {" · "}
      {formatCopy(copy.billingMonthlyCredits, { credits: formatNumber(price.monthlyCredits, localization) })}
    </>
  );
}

function PlanRadioList(props: {
  plans: Plan[];
  groupId: string;
  planKey: string;
  onSelect: (key: string) => void;
  copy: PublicCopy;
  labels: OnboardingCopy;
  localization: PublicLocalization;
}) {
  const { plans, groupId, planKey, onSelect, copy, labels, localization } = props;
  return (
    <fieldset className="mt-5 space-y-3">
      <legend className="sr-only">{labels.choosePlanHeading}</legend>
      {plans.map((offer) => (
        <label
          className="flex cursor-pointer items-start gap-3 rounded-md border border-border p-4"
          key={offer.key}
        >
          <input
            name={groupId}
            type="radio"
            value={offer.key}
            checked={planKey === offer.key}
            onChange={() => onSelect(offer.key)}
          />
          <span>
            <strong className="text-foreground">{offer.label}</strong>
            {" — "}
            {formatCopy(copy.billingMonthlyCredits, { credits: formatNumber(offer.monthlyCredits, localization) })}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function IntervalSelect(props: {
  intervalMonths: number;
  onChange: (months: number) => void;
  copy: PublicCopy;
  labels: OnboardingCopy;
}) {
  const { intervalMonths, onChange, copy, labels } = props;
  return (
    <label className="mt-5 block">
      <span>{labels.intervalLabel}</span>
      <select
        className="ms-3 rounded-md border border-border bg-surface px-3 py-2 text-foreground"
        aria-label={labels.intervalLabel}
        value={intervalMonths}
        onChange={(event) => onChange(Number(event.currentTarget.value))}
      >
        <option value={1}>{copy.billingMonthlyLabel}</option>
        <option value={12}>{copy.billingAnnualLabel}</option>
      </select>
    </label>
  );
}

function ChangedTermsNotice(props: {
  changed: boolean;
  original: Price | undefined;
  current: Price | undefined;
  accepted: boolean;
  onAccept: (checked: boolean) => void;
  copy: PublicCopy;
  labels: OnboardingCopy;
  localization: PublicLocalization;
}) {
  const { changed, original, current, accepted, onAccept, copy, labels, localization } = props;
  if (!changed || !original || !current) return null;
  return (
    <div className="mt-5 rounded-md border border-border p-4">
      <h3 className="font-semibold text-foreground">{labels.changedTermsHeading}</h3>
      <dl className="mt-2 space-y-2">
        <dt>{labels.previousTermsLabel}</dt>
        <dd>
          <Terms price={original} copy={copy} localization={localization} />
        </dd>
        <dt>{labels.currentTermsLabel}</dt>
        <dd>
          <Terms price={current} copy={copy} localization={localization} />
        </dd>
      </dl>
      <label className="mt-4 flex gap-2">
        <input type="checkbox" checked={accepted} onChange={(event) => onAccept(event.currentTarget.checked)} />
        {labels.acceptTermsLabel}
      </label>
    </div>
  );
}

function usePlanSelectionState(overview: Overview, remembered: RememberedChoices) {
  const [planKey, setPlanKey] = useState(remembered.choices.plan ?? "");
  const [intervalMonths, setIntervalMonths] = useState(remembered.choices.interval === "annual" ? 12 : 1);
  const [accepted, setAccepted] = useState(false);
  const checkout = useCheckout();
  const plan = overview.plans.find((item) => item.key === planKey);
  const price = plan?.prices.find((item) => item.intervalMonths === intervalMonths);
  const changed = hasTermsChanged({ remembered, planKey, intervalMonths, plan, price });
  const enabled = canStartCheckout({
    salesOpen: overview.salesOpen,
    price,
    changed,
    accepted,
    remembered,
    opening: checkout.opening !== undefined,
  });
  const selectPlan = (key: string) => {
    setPlanKey(key);
    setAccepted(false);
  };
  const selectInterval = (months: number) => {
    setIntervalMonths(months);
    setAccepted(false);
  };
  return {
    planKey,
    intervalMonths,
    accepted,
    setAccepted,
    checkout,
    changed,
    enabled,
    currentPrice: toCurrentPrice(plan, price),
    selectPlan,
    selectInterval,
  };
}

type PlanSelectionState = ReturnType<typeof usePlanSelectionState>;

function PlanCheckoutFooter({
  state,
  copy,
  labels,
}: {
  state: PlanSelectionState;
  copy: PublicCopy;
  labels: OnboardingCopy;
}) {
  return (
    <>
      <p className="mt-4 text-sm">{copy.billingRefundRule}</p>
      <CheckoutProblem checkout={state.checkout} copy={copy} />
      <Button
        className="mt-5"
        type="button"
        disabled={!state.enabled}
        onClick={() =>
          state.checkout.start({ kind: "plan", planKey: state.planKey, intervalMonths: state.intervalMonths })
        }
      >
        {state.checkout.opening ? copy.billingCheckoutPending : labels.checkoutLabel}
      </Button>
    </>
  );
}

function PlanSelectionForm(props: Props & { groupId: string }) {
  const { groupId, overview, remembered, copy, labels, localization } = props;
  const state = usePlanSelectionState(overview, remembered);
  return (
    <>
      <PlanRadioList
        plans={overview.plans}
        groupId={groupId}
        planKey={state.planKey}
        onSelect={state.selectPlan}
        copy={copy}
        labels={labels}
        localization={localization}
      />
      <IntervalSelect
        intervalMonths={state.intervalMonths}
        onChange={state.selectInterval}
        copy={copy}
        labels={labels}
      />
      {state.currentPrice && (
        <p className="mt-4">
          <Terms price={state.currentPrice} copy={copy} localization={localization} />
        </p>
      )}
      <ChangedTermsNotice
        changed={state.changed}
        original={remembered.originalPrice}
        current={state.currentPrice}
        accepted={state.accepted}
        onAccept={state.setAccepted}
        copy={copy}
        labels={labels}
        localization={localization}
      />
      <PlanCheckoutFooter state={state} copy={copy} labels={labels} />
    </>
  );
}

/** A remembered preference selects an offer; only the owner's explicit action starts checkout. */
export function OnboardingPlanSelection(props: Props) {
  const { overview, copy, labels } = props;
  const groupId = useId();
  return (
    <section className="mt-6" aria-labelledby={groupId}>
      <h2 className="text-2xl font-semibold text-foreground" id={groupId}>
        {overview.subscription ? labels.choosePlanHeading : labels.firstPlanHeading}
      </h2>
      <p className="mt-2">{copy.billingIntro}</p>
      {!overview.salesOpen && <Alert className="mt-4" title={copy.billingSalesClosedMessage} />}
      {overview.plans.length === 0 ? (
        <p className="mt-4">{copy.billingEmptyMessage}</p>
      ) : (
        <PlanSelectionForm {...props} groupId={groupId} />
      )}
    </section>
  );
}
