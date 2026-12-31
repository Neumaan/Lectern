import type { PrivateAccountClient } from "@acme/api-contract";
import {
  APP_ROUTES,
  BILLING_SIGN_IN_PATH,
  formatCopy,
  formatCurrency,
  formatDateTime,
  formatNumber,
  type PublicCopy,
  type PublicLocalization,
} from "@acme/config";
import { Alert, Button, Card, CardContent, Spinner } from "@acme/ui";
import { useQuery } from "@tanstack/react-query";
import { createLazyRoute } from "@tanstack/react-router";
import { useId, useState } from "react";
import { CardUpdateProblem, UpdateCardAction, useCardUpdate } from "./billing-card-update.tsx";
import { CheckoutProblem, useCheckout, type Checkout } from "./billing-checkout.tsx";
import { CreditPacksSection, CreditsNotice } from "./billing-packs.tsx";
import { keptActionsText, SubscriptionPanel, type Subscription } from "./billing-subscription.tsx";
import { billingOverviewQueryKey, createWorkspaceAccountClient, workspaceClient } from "./workspace-client.ts";
import { AccountErrorAlert } from "./workspace-recovery.tsx";
import { useRuntimeShell, WorkspaceScreen } from "./workspace-screen.tsx";

export const billingPage = createLazyRoute(APP_ROUTES.billing)({ component: BillingPage });
type Overview = Awaited<ReturnType<PrivateAccountClient["billing"]["overview"]>>;
type Plan = Overview["plans"][number];
type Price = Plan["prices"][number];

function intervalLabel(copy: PublicCopy, months: number, localization: PublicLocalization) {
  if (months === 1) return copy.billingMonthlyLabel;
  if (months === 12) return copy.billingAnnualLabel;
  return formatCopy(copy.billingIntervalLabel, { months: formatNumber(months, localization) });
}

type PlanCopy = { copy: PublicCopy; localization: PublicLocalization };
type Offers = PlanCopy & { checkout: Checkout; salesOpen: boolean; refundRuleId: string };

function BuyAction({ plan, price, priceId, ...offers }: Offers & { plan: Plan; price: Price; priceId: string }) {
  const { copy, localization, checkout, salesOpen, refundRuleId } = offers;
  if (!salesOpen) return null;
  if (!price.forSale) return <dd className="text-sm text-muted-foreground">{copy.billingNotForSaleMessage}</dd>;
  const { intervalMonths } = price;
  const { opening } = checkout;
  const isOpening =
    opening?.kind === "plan" && opening.planKey === plan.key && opening.intervalMonths === intervalMonths;
  const interval = intervalLabel(copy, intervalMonths, localization);
  return (
    <dd className="mt-2">
      <Button
        aria-describedby={`${priceId} ${refundRuleId}`}
        className="h-auto min-h-9 w-full whitespace-normal"
        disabled={opening !== undefined}
        focusableWhenDisabled
        onClick={() => checkout.start({ kind: "plan", planKey: plan.key, intervalMonths })}
        type="button"
      >
        {isOpening
          ? copy.billingCheckoutPending
          : formatCopy(copy.billingBuyLabel, { plan: plan.label, interval })}
      </Button>
    </dd>
  );
}

function PriceRow({ price, ...offers }: Offers & { plan: Plan; price: Price }) {
  const { copy, localization } = offers;
  const priceId = useId();
  // The catalog stores US cents, whatever currency the published localization names.
  const usd = { ...localization, currency: "USD" };
  return (
    <div>
      <dt className="text-sm text-muted-foreground">{intervalLabel(copy, price.intervalMonths, localization)}</dt>
      <dd className="text-sm" id={priceId}>
        <span className="text-xl font-semibold tabular-nums">{formatCurrency(price.usdCents, usd)}</span>{" "}
        {price.taxIncluded ? copy.taxIncludedLabel : copy.plusTaxLabel}
      </dd>
      <BuyAction {...offers} price={price} priceId={priceId} />
    </div>
  );
}

function PlanCard({ plan, ...offers }: Offers & { plan: Plan }) {
  const { copy, localization } = offers;
  return (
    <Card className="h-full">
      <CardContent>
        <h2 className="text-xl font-semibold text-foreground">{plan.label}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {formatCopy(copy.billingMonthlyCredits, { credits: formatNumber(plan.monthlyCredits, localization) })}
        </p>
        <dl className="mt-5 space-y-4">
          {plan.prices.map((price) => (
            <PriceRow {...offers} key={price.intervalMonths} plan={plan} price={price} />
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

function SubscriptionNotice({ subscription, copy, localization }: PlanCopy & { subscription: Subscription }) {
  const kept = keptActionsText(copy, subscription.keptActions);
  if (subscription.state === "grace" && subscription.renewalStatus === "confirming") {
    return <Alert className="mb-6" title={copy.billingConfirmingRenewalMessage} />;
  }
  if (subscription.state === "grace" && subscription.graceEndsAt !== undefined) {
    const date = formatDateTime(subscription.graceEndsAt, localization);
    const body = `${formatCopy(copy.billingPaymentProblemBody, { date })} ${kept}`;
    return (
      <Alert className="mb-6" title={copy.billingPaymentProblemHeading} variant="destructive">
        {body}
      </Alert>
    );
  }
  if (subscription.state === "ended") {
    return (
      <Alert className="mb-6" title={copy.billingEndedHeading}>
        {`${copy.billingPeriodEndedMessage} ${kept}`}
      </Alert>
    );
  }
  return null;
}

function BillingNotices({
  overview,
  cardUpdate,
  copy,
  localization,
}: PlanCopy & { overview: Overview; cardUpdate: ReturnType<typeof useCardUpdate> }) {
  const { subscription, credits } = overview;
  const canUpdateCard = isLiveSubscription(subscription);
  return (
    <>
      {credits && <CreditsNotice credits={credits} copy={copy} localization={localization} />}
      <p className="mb-6 text-sm">
        <a
          className="rounded-sm font-medium text-link hover:text-link-hover hover:underline"
          href={APP_ROUTES.billingCredits}
        >
          {copy.billingViewCreditsLabel}
        </a>
      </p>
      {canUpdateCard && <CardUpdateProblem cardUpdate={cardUpdate} copy={copy} />}
      {canUpdateCard && <UpdateCardAction cardUpdate={cardUpdate} copy={copy} />}
    </>
  );
}

function PlanCatalogSection({ plans, offers }: { plans: Overview["plans"]; offers: Offers }) {
  const { copy, refundRuleId } = offers;
  if (plans.length === 0) return <output>{copy.billingEmptyMessage}</output>;
  return (
    <>
      <p>{copy.billingIntro}</p>
      <p className="mt-2 text-sm" id={refundRuleId}>
        {copy.billingRefundRule}
      </p>
      <ul className="my-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {plans.map((plan) => (
          <li className="min-w-0 wrap-anywhere" key={plan.key}>
            <PlanCard {...offers} plan={plan} />
          </li>
        ))}
      </ul>
    </>
  );
}

function isLiveSubscription(subscription: Overview["subscription"]): subscription is Subscription {
  return subscription !== undefined && subscription.state !== "ended";
}

function SubscriptionSection({ overview, copy, localization }: PlanCopy & { overview: Overview }) {
  const { subscription, plans } = overview;
  if (isLiveSubscription(subscription)) {
    return (
      <>
        {subscription.state === "grace" && (
          <SubscriptionNotice subscription={subscription} copy={copy} localization={localization} />
        )}
        <SubscriptionPanel copy={copy} localization={localization} plans={plans} subscription={subscription} />
      </>
    );
  }
  return subscription ? (
    <SubscriptionNotice subscription={subscription} copy={copy} localization={localization} />
  ) : null;
}

function Plans({ overview, copy, localization }: PlanCopy & { overview: Overview }) {
  const { plans, packs, salesOpen, subscription } = overview;
  const checkout = useCheckout();
  const cardUpdate = useCardUpdate();
  const refundRuleId = useId();
  const [nowMs] = useState(() => Date.now());
  const offers = { copy, localization, checkout, salesOpen, refundRuleId };
  const live = isLiveSubscription(subscription);
  const hasPaidAccess = subscription?.paidAccess === true;
  const hasOffers = plans.length > 0 || packs.length > 0;
  const salesNotice = !salesOpen && checkout.refusal === undefined && hasOffers;
  return (
    <>
      <SubscriptionSection overview={overview} copy={copy} localization={localization} />
      <BillingNotices overview={overview} cardUpdate={cardUpdate} copy={copy} localization={localization} />
      <CheckoutProblem checkout={checkout} copy={copy} />
      {checkout.opening && <output className="sr-only">{copy.billingCheckoutPending}</output>}
      {salesNotice && <Alert className="my-6" title={copy.billingSalesClosedMessage} />}
      {!live && <PlanCatalogSection offers={offers} plans={plans} />}
      <CreditPacksSection
        {...offers}
        hasPaidAccess={hasPaidAccess}
        nowMs={nowMs}
        packs={packs}
        showRefundRule={live || plans.length === 0}
      />
    </>
  );
}

export function BillingPage() {
  const {
    content: { copy },
    screen,
  } = useRuntimeShell();
  const overview = useQuery(
    {
      queryKey: billingOverviewQueryKey,
      queryFn: ({ signal }) => createWorkspaceAccountClient().billing.overview({}, { signal }),
    },
    workspaceClient.queryClient,
  );
  return (
    <WorkspaceScreen {...screen} heading={copy.billingHeading} wide>
      {overview.isPending && <Spinner />}
      {overview.isError && (
        <AccountErrorAlert
          copy={copy}
          error={overview.error}
          fallbackMessage={copy.billingLoadErrorMessage}
          onRetry={() => void overview.refetch()}
          signInHref={BILLING_SIGN_IN_PATH}
        />
      )}
      {overview.isSuccess && <Plans overview={overview.data} copy={copy} localization={screen.localization} />}
    </WorkspaceScreen>
  );
}
