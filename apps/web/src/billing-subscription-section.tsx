import type { PrivateAccountClient } from "@acme/api-contract";
import { formatCopy, formatDateTime, type PublicCopy, type PublicLocalization } from "@acme/config";
import { Alert } from "@acme/ui";
import { useRef, useState } from "react";
import { BillingAnnualUpgradePanel, annualUpgradeOptions } from "./billing-annual-upgrade.tsx";
import { renewalChangeRefusalMessageKey, type RenewalChangeRefusal } from "./billing-change-shared.tsx";
import { PendingRenewalChangePanel } from "./billing-pending-change.tsx";
import { keptActionsText, SubscriptionPanel, type Subscription } from "./billing-subscription.tsx";
import { BillingUpgradePanel, monthlyUpgradeOptions } from "./billing-upgrade.tsx";
import { billingOverviewQueryKey, createWorkspaceAccountClient, workspaceClient } from "./workspace-client.ts";

type Overview = Awaited<ReturnType<PrivateAccountClient["billing"]["overview"]>>;
type PlanCopy = { copy: PublicCopy; localization: PublicLocalization };

export function isLiveSubscription(subscription: Overview["subscription"]): subscription is Subscription {
  return subscription !== undefined && subscription.state !== "ended";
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

function useScheduleAtRenewal(copy: PublicCopy, onChanged: () => void) {
  const client = createWorkspaceAccountClient().billing;
  const scheduleKey = useRef<{ choiceKey: string; requestKey: string } | undefined>(undefined);
  const [scheduling, setScheduling] = useState(false);
  const [scheduleRefusal, setScheduleRefusal] = useState<RenewalChangeRefusal | undefined>(undefined);
  const [scheduleError, setScheduleError] = useState<string | undefined>(undefined);

  async function scheduleAtRenewal(choice: { planKey: string; intervalMonths: number }) {
    if (scheduling) return;
    const choiceKey = `${choice.planKey}:${choice.intervalMonths}`;
    if (scheduleKey.current?.choiceKey !== choiceKey) {
      scheduleKey.current = { choiceKey, requestKey: crypto.randomUUID() };
    }
    const { requestKey } = scheduleKey.current;
    setScheduling(true);
    setScheduleRefusal(undefined);
    setScheduleError(undefined);
    try {
      const result = await client.renewalChange.schedule({ requestKey, ...choice });
      scheduleKey.current = undefined;
      if (result.status === "refused") return setScheduleRefusal(result.reason);
      onChanged();
    } catch {
      setScheduleError(copy.billingRenewalChangeErrorMessage);
    } finally {
      setScheduling(false);
    }
  }

  return { client, scheduleRefusal, scheduleError, scheduleAtRenewal };
}

type AnnualUpgradeFallbackProps = PlanCopy & {
  options: ReturnType<typeof annualUpgradeOptions>;
  salesOpen: boolean;
  subscription: Subscription;
  onChanged: () => void;
};

function AnnualUpgradeWithRenewalFallback(props: AnnualUpgradeFallbackProps) {
  const { copy, localization, options, salesOpen, subscription, onChanged } = props;
  const { client, scheduleRefusal, scheduleError, scheduleAtRenewal } = useScheduleAtRenewal(copy, onChanged);
  return (
    <>
      {scheduleRefusal !== undefined && (
        <Alert
          className="mb-4"
          title={copy[renewalChangeRefusalMessageKey[scheduleRefusal]]}
          variant="destructive"
        />
      )}
      {scheduleError !== undefined && <Alert className="mb-4" title={scheduleError} variant="destructive" />}
      <BillingAnnualUpgradePanel
        copy={copy}
        localization={localization}
        onConfirm={(choice) => client.upgrade.startAnnual(choice)}
        onPreview={(choice) => client.upgrade.previewAnnual(choice)}
        onScheduleAtRenewal={(choice) => void scheduleAtRenewal(choice)}
        onUpgraded={onChanged}
        options={options}
        salesOpen={salesOpen}
        subscription={subscription}
      />
    </>
  );
}

type IntervalUpgradeProps = PlanCopy & {
  overview: Overview;
  subscription: Subscription;
  onChanged: () => void;
};

function IntervalUpgradeSection({ overview, subscription, copy, localization, onChanged }: IntervalUpgradeProps) {
  const client = createWorkspaceAccountClient().billing;
  if (subscription.intervalMonths === 1) {
    return (
      <BillingUpgradePanel
        copy={copy}
        localization={localization}
        onConfirm={(choice) => client.upgrade.start(choice)}
        onPreview={(choice) => client.upgrade.preview(choice)}
        onUpgraded={onChanged}
        options={monthlyUpgradeOptions(subscription, overview.plans)}
        salesOpen={overview.salesOpen}
        subscription={subscription}
      />
    );
  }
  return (
    <AnnualUpgradeWithRenewalFallback
      copy={copy}
      localization={localization}
      onChanged={onChanged}
      options={annualUpgradeOptions(subscription, overview.plans)}
      salesOpen={overview.salesOpen}
      subscription={subscription}
    />
  );
}

type LiveSubscriptionProps = PlanCopy & {
  overview: Overview;
  subscription: Subscription;
};

function LiveSubscriptionSection({ overview, subscription, copy, localization }: LiveSubscriptionProps) {
  const { pendingChange, plans } = overview;
  const refreshOverview = () =>
    void workspaceClient.queryClient.invalidateQueries({ queryKey: billingOverviewQueryKey });
  const client = createWorkspaceAccountClient().billing;
  const currentPlan = {
    planKey: subscription.planKey,
    intervalMonths: subscription.intervalMonths,
    monthlyCredits: subscription.monthlyCredits,
  };
  return (
    <>
      {subscription.state === "grace" && (
        <SubscriptionNotice copy={copy} localization={localization} subscription={subscription} />
      )}
      <SubscriptionPanel copy={copy} localization={localization} plans={plans} subscription={subscription} />
      <PendingRenewalChangePanel
        copy={copy}
        currentPlan={currentPlan}
        localization={localization}
        onChanged={refreshOverview}
        onRemove={(input) => client.renewalChange.remove(input)}
        onSchedule={(input) => client.renewalChange.schedule(input)}
        pending={pendingChange}
        plans={plans}
        subscriptionState={subscription.state}
      />
      <IntervalUpgradeSection
        copy={copy}
        localization={localization}
        onChanged={refreshOverview}
        overview={overview}
        subscription={subscription}
      />
    </>
  );
}

export function SubscriptionSection({ overview, copy, localization }: PlanCopy & { overview: Overview }) {
  const { subscription } = overview;
  if (isLiveSubscription(subscription)) {
    return (
      <LiveSubscriptionSection
        copy={copy}
        localization={localization}
        overview={overview}
        subscription={subscription}
      />
    );
  }
  return subscription ? (
    <SubscriptionNotice copy={copy} localization={localization} subscription={subscription} />
  ) : null;
}
