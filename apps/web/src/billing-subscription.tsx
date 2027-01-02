import type { CancellationRefusal, PrivateAccountClient } from "@acme/api-contract";
import {
  BILLING_SIGN_IN_PATH,
  formatCopy,
  formatDateTime,
  formatNumber,
  type PublicCopy,
  type PublicLocalization,
} from "@acme/config";
import { Alert, Button, Card, CardContent } from "@acme/ui";
import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { billingOverviewQueryKey, createWorkspaceAccountClient, workspaceClient } from "./workspace-client.ts";
import { AccountErrorAlert } from "./workspace-recovery.tsx";

type Overview = Awaited<ReturnType<PrivateAccountClient["billing"]["overview"]>>;
export type Subscription = NonNullable<Overview["subscription"]>;

type PanelCopy = { copy: PublicCopy; localization: PublicLocalization };
type ChangeState = {
  run: () => void;
  pending: boolean;
  error: Error | null;
  refusal: CancellationRefusal | undefined;
  reset: () => void;
};

const cancellationRefusalCopy = {
  not_available: "billingCancelNotAvailableMessage",
  period_ended: "billingCancelPeriodEndedMessage",
} as const satisfies Record<CancellationRefusal, keyof PublicCopy>;

export function keptActionsText(copy: PublicCopy, actions: Subscription["keptActions"]) {
  if (actions.length === 0) return "";
  const labels = {
    view: copy.billingKeptActionViewLabel,
    delete: copy.billingKeptActionDeleteLabel,
    revoke: copy.billingKeptActionRevokeLabel,
  } as const;
  return formatCopy(copy.billingKeptActionsMessage, {
    actions: actions.map((action) => labels[action]).join(", "),
  });
}

function useSubscriptionChange(kind: "cancel" | "undo"): ChangeState {
  const requestKey = useRef<string | undefined>(undefined);
  const mutation = useMutation(
    {
      mutationFn: async (): Promise<CancellationRefusal | undefined> => {
        const key = requestKey.current ?? crypto.randomUUID();
        requestKey.current = key;
        const client = createWorkspaceAccountClient().billing.subscription;
        const result = await (kind === "cancel"
          ? client.cancel({ requestKey: key })
          : client.undo({ requestKey: key }));
        requestKey.current = undefined;
        await workspaceClient.queryClient.invalidateQueries({ queryKey: billingOverviewQueryKey });
        return result.status === "refused" ? result.reason : undefined;
      },
    },
    workspaceClient.queryClient,
  );
  return {
    run: () => {
      if (!mutation.isPending) mutation.mutate();
    },
    pending: mutation.isPending,
    error: mutation.error,
    refusal: mutation.data,
    reset: () => {
      requestKey.current = undefined;
      mutation.reset();
    },
  };
}

function ChangeError({
  copy,
  error,
  refusal,
  fallback,
  onRetry,
}: {
  copy: PublicCopy;
  error: Error | null;
  refusal: CancellationRefusal | undefined;
  fallback: string;
  onRetry: () => void;
}) {
  if (error === null && refusal === undefined) return null;
  return (
    <div className="mt-4">
      {refusal === undefined ? (
        <AccountErrorAlert
          copy={copy}
          error={error}
          fallbackMessage={fallback}
          onRetry={onRetry}
          signInHref={BILLING_SIGN_IN_PATH}
        />
      ) : (
        <Alert title={copy[cancellationRefusalCopy[refusal]]} variant="destructive" />
      )}
    </div>
  );
}

function CancelButtons({
  copy,
  pending,
  onConfirm,
  onKeep,
}: {
  copy: PublicCopy;
  pending: boolean;
  onConfirm: () => void;
  onKeep: () => void;
}) {
  return (
    <div className="mt-4 flex flex-wrap gap-3">
      <Button disabled={pending} focusableWhenDisabled onClick={onConfirm} type="button" variant="destructive">
        {pending ? copy.billingCancelPending : copy.billingCancelConfirmAction}
      </Button>
      <Button disabled={pending} onClick={onKeep} type="button" variant="outline">
        {copy.billingCancelKeepAction}
      </Button>
    </div>
  );
}

function CancelConfirmation({
  subscription,
  copy,
  localization,
  change,
  onKeep,
}: PanelCopy & { subscription: Subscription; change: ChangeState; onKeep: () => void }) {
  const date = subscription.periodEnd === undefined ? "" : formatDateTime(subscription.periodEnd, localization);
  const body = `${formatCopy(copy.billingCancelConfirmBody, { date })} ${keptActionsText(copy, subscription.keptActions)}`;
  return (
    <section aria-label={copy.billingCancelConfirmHeading} className="mt-4">
      <Card>
        <CardContent>
          <h3 className="text-lg font-semibold text-foreground">{copy.billingCancelConfirmHeading}</h3>
          <p className="mt-2 text-sm text-foreground">{body}</p>
          <ChangeError
            copy={copy}
            error={change.error}
            fallback={copy.billingCancelErrorMessage}
            onRetry={change.run}
            refusal={change.refusal}
          />
          <CancelButtons copy={copy} onConfirm={change.run} onKeep={onKeep} pending={change.pending} />
        </CardContent>
      </Card>
    </section>
  );
}

function ActiveActions(props: PanelCopy & { subscription: Subscription; date: string; change: ChangeState }) {
  const { subscription, copy, localization, date, change } = props;
  const [confirming, setConfirming] = useState(false);
  const onKeep = () => {
    change.reset();
    setConfirming(false);
  };
  return (
    <>
      {subscription.periodEnd !== undefined && (
        <p className="mt-3 text-sm">{formatCopy(copy.billingRenewsOnMessage, { date })}</p>
      )}
      {confirming ? (
        <CancelConfirmation
          change={change}
          copy={copy}
          localization={localization}
          onKeep={onKeep}
          subscription={subscription}
        />
      ) : (
        <div className="mt-4">
          <Button onClick={() => setConfirming(true)} type="button" variant="outline">
            {copy.billingCancelAction}
          </Button>
        </div>
      )}
    </>
  );
}

function EndingActions({
  copy,
  date,
  kept,
  change,
}: {
  copy: PublicCopy;
  date: string;
  kept: string;
  change: ChangeState;
}) {
  return (
    <>
      <Alert className="mt-4" title={copy.billingEndingHeading}>
        {`${formatCopy(copy.billingEndingBody, { date })} ${kept}`}
      </Alert>
      <ChangeError
        copy={copy}
        error={change.error}
        fallback={copy.billingUndoErrorMessage}
        onRetry={change.run}
        refusal={change.refusal}
      />
      <div className="mt-4">
        <Button disabled={change.pending} focusableWhenDisabled onClick={change.run} type="button">
          {change.pending ? copy.billingUndoPending : copy.billingUndoAction}
        </Button>
      </div>
    </>
  );
}

/** Displays the active or ending subscription with confirmation-guarded cancel and undo actions. */
export function SubscriptionPanel({
  subscription,
  plans,
  copy,
  localization,
}: PanelCopy & { subscription: Subscription; plans: Overview["plans"] }) {
  const cancel = useSubscriptionChange("cancel");
  const undo = useSubscriptionChange("undo");
  const planLabel = plans.find((plan) => plan.key === subscription.planKey)?.label ?? subscription.planKey;
  const date = subscription.periodEnd === undefined ? "" : formatDateTime(subscription.periodEnd, localization);
  const credits = formatNumber(subscription.monthlyCredits, localization);
  return (
    <Card className="mb-6">
      <CardContent>
        <h2 className="text-xl font-semibold text-foreground">
          {formatCopy(copy.billingCurrentPlanHeading, { plan: planLabel })}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{formatCopy(copy.billingMonthlyCredits, { credits })}</p>
        {subscription.state === "active" && (
          <ActiveActions
            change={cancel}
            copy={copy}
            date={date}
            localization={localization}
            subscription={subscription}
          />
        )}
        {subscription.state === "ending" && (
          <EndingActions
            change={undo}
            copy={copy}
            date={date}
            kept={keptActionsText(copy, subscription.keptActions)}
          />
        )}
      </CardContent>
    </Card>
  );
}
