import {
  formatCopy,
  formatCurrency,
  formatDateTime,
  formatNumber,
  type PublicCopy,
  type PublicLocalization,
} from "@acme/config";
import { Alert, Button, Card, CardContent } from "@acme/ui";
import {
  renewalChangeRefusalMessageKey,
  usdLocalization,
  type BillingChangeOption,
  type RenewalChangeRefusal,
} from "./billing-change-shared.tsx";
import { PlanOptionsGrid } from "./billing-change-views.tsx";

export type PendingRenewalChangeView = {
  kind: "renewal" | "price_change";
  planKey: string;
  intervalMonths: number;
  usdCents: number;
  taxIncluded: boolean;
  monthlyCredits: number;
  effectiveAt: string;
  status: "pending" | "failed";
  droppedOnFailure: boolean;
};

export type PendingTarget = { label: string; interval: string };

export type PendingActionControls = {
  replacing: boolean;
  savingOptionKey: string | undefined;
  removing: boolean;
  refusal: RenewalChangeRefusal | undefined;
  error: string | undefined;
  removedNotice: boolean;
  busy: boolean;
  handleSelect: (option: BillingChangeOption) => Promise<void>;
  handleRemove: () => Promise<void>;
  toggleReplace: () => void;
};

type PendingChangeAlertsProps = {
  copy: PublicCopy;
  droppedOnFailure: boolean;
  target: PendingTarget;
  actions: PendingActionControls;
};

function PendingChangeAlerts({ copy, droppedOnFailure, target, actions }: PendingChangeAlertsProps) {
  return (
    <>
      {droppedOnFailure && (
        <Alert className="mt-4" title={copy.billingRenewalChangeDroppedHeading} variant="destructive">
          {formatCopy(copy.billingRenewalChangeDroppedBody, {
            plan: target.label,
            interval: target.interval,
          })}
        </Alert>
      )}
      {actions.refusal !== undefined && (
        <Alert
          className="mt-4"
          title={copy[renewalChangeRefusalMessageKey[actions.refusal]]}
          variant="destructive"
        />
      )}
      {actions.error !== undefined && <Alert className="mt-4" title={actions.error} variant="destructive" />}
      {actions.removedNotice && <Alert className="mt-4" title={copy.billingRenewalChangeRemovedMessage} />}
    </>
  );
}

function PendingChangeActions({
  copy,
  canReplace,
  actions,
}: {
  copy: PublicCopy;
  canReplace: boolean;
  actions: PendingActionControls;
}) {
  return (
    <div className="mt-4 flex flex-wrap gap-3">
      {canReplace && (
        <Button disabled={actions.busy} onClick={actions.toggleReplace} type="button" variant="outline">
          {actions.replacing
            ? copy.billingRenewalChangeCancelReplaceLabel
            : copy.billingRenewalChangeReplaceActionLabel}
        </Button>
      )}
      <Button
        disabled={actions.busy}
        focusableWhenDisabled
        onClick={() => void actions.handleRemove()}
        type="button"
        variant="outline"
      >
        {actions.removing ? copy.billingRenewalChangeRemovingLabel : copy.billingRenewalChangeRemoveActionLabel}
      </Button>
    </div>
  );
}

type PendingChangeDetailsProps = {
  copy: PublicCopy;
  localization: PublicLocalization;
  pending: PendingRenewalChangeView;
  target: PendingTarget;
  canReplace: boolean;
  actions: PendingActionControls;
};

function PendingChangeDetails(props: PendingChangeDetailsProps) {
  const { copy, localization, pending, target, canReplace, actions } = props;
  const usd = usdLocalization(localization);
  const effectiveDate = formatDateTime(pending.effectiveAt, localization);
  const priceText = `${formatCurrency(pending.usdCents, usd)} ${pending.taxIncluded ? copy.taxIncludedLabel : copy.plusTaxLabel}`;
  const credits = formatNumber(pending.monthlyCredits, localization);
  return (
    <Card className="mt-4">
      <CardContent>
        <h3 className="text-lg font-semibold text-foreground">
          {target.label} ({target.interval})
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">{formatCopy(copy.billingMonthlyCredits, { credits })}</p>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-sm text-muted-foreground">{copy.billingRenewalChangeEffectiveDateLabel}</dt>
            <dd className="text-sm font-medium">{effectiveDate}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{copy.billingRenewalChangeNewPriceLabel}</dt>
            <dd className="text-sm font-medium tabular-nums">{priceText}</dd>
          </div>
        </dl>
        <p className="mt-3 text-sm text-muted-foreground">
          {formatCopy(copy.billingRenewalChangeUnchangedNote, { date: effectiveDate })}
        </p>
        <PendingChangeActions actions={actions} canReplace={canReplace} copy={copy} />
      </CardContent>
    </Card>
  );
}

function PendingOptionsSection({
  hasPending,
  copy,
  localization,
  options,
  actions,
}: {
  hasPending: boolean;
  copy: PublicCopy;
  localization: PublicLocalization;
  options: readonly BillingChangeOption[];
  actions: PendingActionControls;
}) {
  return (
    <div className="mt-4">
      {hasPending && (
        <h3 className="mb-3 text-base font-semibold text-foreground">
          {copy.billingRenewalChangeChooseReplacementHeading}
        </h3>
      )}
      <PlanOptionsGrid
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
        copy={copy}
        disabled={actions.busy}
        localization={localization}
        onSelect={(option) => void actions.handleSelect(option)}
        options={options}
        pendingLabel={copy.billingRenewalChangeConfirmPendingLabel}
        savingOptionKey={actions.savingOptionKey}
        selectTemplate={copy.billingRenewalChangeSelectOptionLabel}
      />
    </div>
  );
}

function shouldShowOptions(
  hasPending: boolean,
  subscriptionState: "active" | "ending" | "grace" | "ended",
  replacing: boolean,
  optionCount: number,
): boolean {
  if (optionCount === 0) return false;
  return hasPending ? replacing : subscriptionState === "active";
}

type PendingChangeSectionBodyProps = {
  pending: PendingRenewalChangeView | undefined;
  subscriptionState: "active" | "ending" | "grace" | "ended";
  options: readonly BillingChangeOption[];
  copy: PublicCopy;
  localization: PublicLocalization;
  actions: PendingActionControls;
  target: PendingTarget;
};

export function PendingChangeSectionBody(props: PendingChangeSectionBodyProps) {
  const { pending, subscriptionState, options, copy, localization, actions, target } = props;
  const hasPending = pending !== undefined;
  const showOptions = shouldShowOptions(hasPending, subscriptionState, actions.replacing, options.length);
  const canReplace = subscriptionState === "active" && options.length > 0;
  return (
    <>
      <PendingChangeAlerts
        actions={actions}
        copy={copy}
        droppedOnFailure={pending?.droppedOnFailure === true}
        target={target}
      />
      {pending !== undefined && (
        <PendingChangeDetails
          actions={actions}
          canReplace={canReplace}
          copy={copy}
          localization={localization}
          pending={pending}
          target={target}
        />
      )}
      {showOptions && (
        <PendingOptionsSection
          actions={actions}
          copy={copy}
          hasPending={hasPending}
          localization={localization}
          options={options}
        />
      )}
    </>
  );
}
