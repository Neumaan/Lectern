import { formatCopy, formatCurrency, formatNumber, type PublicCopy, type PublicLocalization } from "@acme/config";
import { Button, Card, CardContent } from "@acme/ui";
import type { ReactNode } from "react";
import { UpgradePreviewCard, UpgradeStatusAlerts } from "./billing-change-alerts.tsx";
import {
  intervalLabel,
  planOptionKey,
  usdLocalization,
  type BillingChangeOption,
  type UpgradeRefusal,
} from "./billing-change-shared.tsx";

type PlanOptionCardProps = {
  option: BillingChangeOption;
  copy: PublicCopy;
  localization: PublicLocalization;
  usd: PublicLocalization;
  disabled: boolean;
  selectTemplate: string;
  isSaving: boolean;
  pendingLabel: string | undefined;
  onSelect: (option: BillingChangeOption) => void;
};

function OptionCardAction(
  props: Pick<
    PlanOptionCardProps,
    "option" | "copy" | "disabled" | "isSaving" | "pendingLabel" | "selectTemplate" | "onSelect"
  > & { interval: string },
) {
  const { option, copy, isSaving, pendingLabel } = props;
  if (!option.forSale)
    return <p className="mt-4 text-sm text-muted-foreground">{copy.billingNotForSaleMessage}</p>;
  const label =
    isSaving && pendingLabel !== undefined
      ? pendingLabel
      : formatCopy(props.selectTemplate, { plan: option.planLabel, interval: props.interval });
  return (
    <div className="mt-4">
      <Button
        className="h-auto min-h-9 w-full whitespace-normal"
        disabled={props.disabled}
        focusableWhenDisabled
        onClick={() => props.onSelect(option)}
        type="button"
      >
        {label}
      </Button>
    </div>
  );
}

function PlanOptionCard(props: PlanOptionCardProps) {
  const { option, copy, localization, usd } = props;
  const interval = intervalLabel(copy, option.intervalMonths, localization);
  const credits = formatNumber(option.monthlyCredits, localization);
  return (
    <Card className="h-full">
      <CardContent>
        <h3 className="text-lg font-semibold text-foreground">{option.planLabel}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{formatCopy(copy.billingMonthlyCredits, { credits })}</p>
        <p className="mt-2 text-sm">
          <span className="text-xl font-semibold tabular-nums">{formatCurrency(option.usdCents, usd)}</span>{" "}
          {option.taxIncluded ? copy.taxIncludedLabel : copy.plusTaxLabel} ({interval})
        </p>
        <OptionCardAction {...props} interval={interval} />
      </CardContent>
    </Card>
  );
}

type PlanOptionsGridProps = {
  options: readonly BillingChangeOption[];
  copy: PublicCopy;
  localization: PublicLocalization;
  disabled: boolean;
  selectTemplate: string;
  savingOptionKey?: string | undefined;
  pendingLabel?: string | undefined;
  className?: string | undefined;
  onSelect: (option: BillingChangeOption) => void;
};

export function PlanOptionsGrid(props: PlanOptionsGridProps) {
  const { options, className = "mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3", savingOptionKey } = props;
  const usd = usdLocalization(props.localization);
  return (
    <ul className={className}>
      {options.map((option) => {
        const key = planOptionKey(option);
        return (
          <li className="min-w-0 wrap-anywhere" key={key}>
            <PlanOptionCard
              {...props}
              isSaving={savingOptionKey === key}
              option={option}
              pendingLabel={props.pendingLabel}
              usd={usd}
            />
          </li>
        );
      })}
    </ul>
  );
}

type UpgradePreviewData = {
  chargeCents: number;
  taxCents: number;
  totalCents: number;
  taxIncluded: boolean;
  keptCredits: number;
  addedCredits: number;
  totalCreditsAfter: number;
  renewalDate: string;
  nextMonthCredits?: number | undefined;
};

type UpgradePreviewLabels = {
  addedCreditsLabel: string;
  chargeLabel: string;
  renewalDateLabel: string;
};

type UpgradeFlowSummary = {
  headingId: string;
  actionUrl: string | undefined;
  error: string | undefined;
  loadingPreview: boolean;
  confirming: boolean;
  refusal: UpgradeRefusal | undefined;
  selected: BillingChangeOption | undefined;
  selectOption: (option: BillingChangeOption) => Promise<void>;
  confirmUpgrade: () => Promise<void>;
  cancelSelection: () => void;
};

type UpgradePanelSectionProps = {
  flow: UpgradeFlowSummary;
  copy: PublicCopy;
  localization: PublicLocalization;
  blocker: UpgradeRefusal | undefined;
  options: readonly BillingChangeOption[];
  labels: {
    heading: string;
    intro: string;
    loadingLabel: string;
    refusalMap: Readonly<Record<UpgradeRefusal, keyof PublicCopy>>;
    preview: UpgradePreviewLabels;
  };
  preview: UpgradePreviewData | undefined;
  success: { credits: number; date: string; template: string } | undefined;
  children?: ReactNode;
};

function buildAlertsProps(props: UpgradePanelSectionProps) {
  const { flow, copy, localization, blocker, labels } = props;
  return {
    actionUrl: flow.actionUrl,
    blocker,
    copy,
    error: flow.error,
    loadingLabel: labels.loadingLabel,
    loadingPreview: flow.loadingPreview,
    localization,
    refusal: flow.refusal,
    refusalMap: labels.refusalMap,
    success: props.success,
  };
}

export function UpgradePanelSection(props: UpgradePanelSectionProps) {
  const { flow, copy, localization, blocker, labels } = props;
  return (
    <section aria-labelledby={flow.headingId} className="mb-6">
      <h2 className="text-xl font-semibold text-foreground" id={flow.headingId}>
        {labels.heading}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{labels.intro}</p>
      <UpgradeStatusAlerts {...buildAlertsProps(props)} />
      {flow.selected && props.preview && (
        <UpgradePreviewCard
          {...props.preview}
          {...labels.preview}
          confirming={flow.confirming}
          copy={copy}
          localization={localization}
          onCancel={flow.cancelSelection}
          onConfirm={() => void flow.confirmUpgrade()}
          option={flow.selected}
        />
      )}
      {props.children}
      {blocker === undefined && flow.selected === undefined && (
        <PlanOptionsGrid
          copy={copy}
          disabled={flow.loadingPreview || flow.confirming}
          localization={localization}
          onSelect={(option) => void flow.selectOption(option)}
          options={props.options}
          selectTemplate={copy.billingUpgradeSelectActionLabel}
        />
      )}
    </section>
  );
}
