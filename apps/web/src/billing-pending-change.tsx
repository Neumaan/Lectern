import { defaultPublicContent, type PublicCopy, type PublicLocalization } from "@acme/config";
import { useId, useRef, useState } from "react";
import {
  collectPlanOptions,
  getOrCreateRequestKey,
  intervalLabel,
  type BillingCatalogPlan,
  type BillingChangeOption,
  type RenewalChangeRefusal,
} from "./billing-change-shared.tsx";
import {
  PendingChangeSectionBody,
  type PendingActionControls,
  type PendingRenewalChangeView,
  type PendingTarget,
} from "./billing-pending-change-views.tsx";

export type { PendingRenewalChangeView };

export type ScheduleRenewalChangeResult =
  | { status: "ok"; pending: PendingRenewalChangeView }
  | { status: "refused"; reason: RenewalChangeRefusal };

export type RemovePendingChangeResult =
  | { status: "ok"; removed: boolean }
  | { status: "refused"; reason: "unavailable" };

type PlanSummary = { planKey: string; intervalMonths: number; monthlyCredits: number };
type CatalogPrice = BillingCatalogPlan["prices"][number];

function matchesPlanPrice(
  target: { planKey: string; intervalMonths: number } | undefined,
  planKey: string,
  intervalMonths: number,
): boolean {
  return target !== undefined && planKey === target.planKey && intervalMonths === target.intervalMonths;
}

function isRenewalTarget(
  current: PlanSummary,
  plan: BillingCatalogPlan,
  price: CatalogPrice,
  exclude?: { planKey: string; intervalMonths: number },
): boolean {
  if (matchesPlanPrice(current, plan.key, price.intervalMonths)) return false;
  if (matchesPlanPrice(exclude, plan.key, price.intervalMonths)) return false;
  if (price.intervalMonths < current.intervalMonths) return true;
  const moreCredits = plan.monthlyCredits > current.monthlyCredits;
  const samePlanToAnnual =
    plan.key === current.planKey && current.intervalMonths === 1 && price.intervalMonths > 1;
  return !moreCredits && !samePlanToAnnual;
}

/** Filters visible catalog prices to downgrade or shorter-interval targets that take effect at renewal. */
export function renewalChangeOptions(
  current: PlanSummary,
  plans: readonly BillingCatalogPlan[],
  exclude?: { planKey: string; intervalMonths: number },
): BillingChangeOption[] {
  return collectPlanOptions(plans, (plan, price) => isRenewalTarget(current, plan, price, exclude));
}

type PendingChangeActionsConfig = {
  copy: PublicCopy;
  onSchedule: (choice: {
    requestKey: string;
    planKey: string;
    intervalMonths: number;
  }) => Promise<ScheduleRenewalChangeResult>;
  onRemove: (choice: { requestKey: string }) => Promise<RemovePendingChangeResult>;
  onChanged: (() => void) | undefined;
};

type ActionSetters = {
  setRefusal: (value: RenewalChangeRefusal | undefined) => void;
  setError: (value: string | undefined) => void;
  setRemovedNotice: (value: boolean) => void;
  setReplacing: (value: boolean) => void;
};

type PendingActionOptions<T extends { status: "ok" } | { status: "refused"; reason: RenewalChangeRefusal }> = {
  action: () => Promise<T>;
  cleanup: () => void;
  errorMessage: string;
  setters: ActionSetters;
  onSuccess: () => void;
};

async function executePendingAction<
  T extends { status: "ok" } | { status: "refused"; reason: RenewalChangeRefusal },
>({ action, cleanup, errorMessage, setters, onSuccess }: PendingActionOptions<T>) {
  setters.setRefusal(undefined);
  setters.setError(undefined);
  setters.setRemovedNotice(false);
  try {
    const result = await action();
    cleanup();
    if (result.status === "refused") return setters.setRefusal(result.reason);
    setters.setReplacing(false);
    onSuccess();
  } catch {
    setters.setError(errorMessage);
  }
}

type ActionRunContext = {
  config: PendingChangeActionsConfig;
  setters: ActionSetters;
};

async function scheduleOption(
  option: BillingChangeOption,
  ctx: ActionRunContext & {
    scheduleKeys: Map<string, string>;
    setSavingOptionKey: (key: string | undefined) => void;
  },
) {
  const { key, requestKey } = getOrCreateRequestKey(ctx.scheduleKeys, option);
  ctx.setSavingOptionKey(key);
  await executePendingAction({
    action: () =>
      ctx.config.onSchedule({ requestKey, planKey: option.planKey, intervalMonths: option.intervalMonths }),
    cleanup: () => ctx.scheduleKeys.delete(key),
    errorMessage: ctx.config.copy.billingRenewalChangeErrorMessage,
    setters: ctx.setters,
    onSuccess: () => ctx.config.onChanged?.(),
  });
  ctx.setSavingOptionKey(undefined);
}

async function removePending(
  ctx: ActionRunContext & {
    removeKey: { current: string | undefined };
    setRemoving: (value: boolean) => void;
  },
) {
  const requestKey = ctx.removeKey.current ?? crypto.randomUUID();
  ctx.removeKey.current = requestKey;
  ctx.setRemoving(true);
  await executePendingAction({
    action: () => ctx.config.onRemove({ requestKey }),
    cleanup: () => {
      ctx.removeKey.current = undefined;
    },
    errorMessage: ctx.config.copy.billingRenewalChangeErrorMessage,
    setters: ctx.setters,
    onSuccess: () => {
      ctx.setters.setRemovedNotice(true);
      ctx.config.onChanged?.();
    },
  });
  ctx.setRemoving(false);
}

function usePendingActionState() {
  const [replacing, setReplacing] = useState(false);
  const [savingOptionKey, setSavingOptionKey] = useState<string | undefined>(undefined);
  const [removing, setRemoving] = useState(false);
  const [refusal, setRefusal] = useState<RenewalChangeRefusal | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const [removedNotice, setRemovedNotice] = useState(false);
  const setters: ActionSetters = { setRefusal, setError, setRemovedNotice, setReplacing };
  return {
    state: { replacing, savingOptionKey, removing, refusal, error, removedNotice },
    setters,
    setReplacing,
    setSavingOptionKey,
    setRemoving,
  };
}

function usePendingChangeActions(config: PendingChangeActionsConfig): PendingActionControls {
  const scheduleKeys = useRef(new Map<string, string>());
  const removeKey = useRef<string | undefined>(undefined);
  const { state, setters, setReplacing, setSavingOptionKey, setRemoving } = usePendingActionState();
  const busy = state.removing || state.savingOptionKey !== undefined;
  const handleSelect = async (option: BillingChangeOption) => {
    if (busy) return;
    await scheduleOption(option, { config, setters, scheduleKeys: scheduleKeys.current, setSavingOptionKey });
  };
  const handleRemove = async () => {
    if (busy) return;
    await removePending({ config, setters, removeKey, setRemoving });
  };
  const toggleReplace = () => {
    setters.setRefusal(undefined);
    setters.setError(undefined);
    setReplacing((current) => !current);
  };
  return { ...state, busy, handleSelect, handleRemove, toggleReplace };
}

function resolvePendingTarget(
  pending: PendingRenewalChangeView | undefined,
  plans: readonly BillingCatalogPlan[],
  copy: PublicCopy,
  localization: PublicLocalization,
): PendingTarget {
  if (pending === undefined) return { label: "", interval: "" };
  return {
    label: plans.find((plan) => plan.key === pending.planKey)?.label ?? pending.planKey,
    interval: intervalLabel(copy, pending.intervalMonths, localization),
  };
}

type PendingRenewalChangePanelProps = {
  pending: PendingRenewalChangeView | undefined;
  plans: readonly BillingCatalogPlan[];
  currentPlan: PlanSummary;
  subscriptionState: "active" | "ending" | "grace" | "ended";
  localization: PublicLocalization;
  copy?: PublicCopy | undefined;
  onSchedule: PendingChangeActionsConfig["onSchedule"];
  onRemove: PendingChangeActionsConfig["onRemove"];
  onChanged?: (() => void) | undefined;
};

/** Accessible panel for viewing, replacing, removing, and recovering a scheduled renewal plan change. */
export function PendingRenewalChangePanel(props: PendingRenewalChangePanelProps) {
  const { pending, plans, currentPlan, subscriptionState, localization, copy = defaultPublicContent.copy } = props;
  const headingId = useId();
  const actions = usePendingChangeActions({
    copy,
    onSchedule: props.onSchedule,
    onRemove: props.onRemove,
    onChanged: props.onChanged,
  });
  const exclude = pending ? { planKey: pending.planKey, intervalMonths: pending.intervalMonths } : undefined;
  const options = renewalChangeOptions(currentPlan, plans, exclude);
  if (pending === undefined && options.length === 0) return null;
  const hasPending = pending !== undefined;
  const target = resolvePendingTarget(pending, plans, copy, localization);
  return (
    <section aria-labelledby={headingId} className="mb-6">
      <h2 className="text-xl font-semibold text-foreground" id={headingId}>
        {hasPending ? copy.billingRenewalChangePendingHeading : copy.billingRenewalChangeScheduleHeading}
      </h2>
      {!hasPending && <p className="mt-1 text-sm text-muted-foreground">{copy.billingRenewalChangeIntro}</p>}
      <PendingChangeSectionBody
        actions={actions}
        copy={copy}
        localization={localization}
        options={options}
        pending={pending}
        subscriptionState={subscriptionState}
        target={target}
      />
    </section>
  );
}
