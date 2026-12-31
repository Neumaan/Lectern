import type { Database } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { z } from "zod";
import { refused, startCheckout, type CheckoutOptions, type CheckoutResult } from "./checkout.ts";
import { syncCustomerAddress } from "./dodo-customer.ts";
import { requestPaymentMethodUpdate } from "./dodo-records.ts";
import type { Offer } from "./orders.ts";
import { readSubscriptionState } from "./subscription-state.ts";
import type { AccessEndedNotifier, SyncTarget } from "./sync.ts";

export type CardUpdateResult =
  | { status: "open"; url: string }
  | { status: "refused"; reason: "unavailable" | "no_subscription" | "subscription_ended" };

type PlanPrice = {
  intervalMonths: number;
  usdCents: number;
  taxIncluded: boolean;
  dodoProductId?: string | undefined;
};

/** The plans of one published settings version. */
export type PlanCatalog = {
  version: number;
  newSalesAllowed: boolean;
  graceDays?: number | undefined;
  keptActions?: readonly ("view" | "delete" | "revoke")[] | undefined;
  plans: {
    key: string;
    label: string;
    visible: boolean;
    order: number;
    monthlyCredits: number;
    prices: PlanPrice[];
  }[];
};

export type CustomerOptions = Pick<AccessEndedNotifier, "onAccessEnded" | "deliverNotices"> & {
  database: Pick<Database, "withTenant">;
  now: () => Date;
  /** The catalog of the active published settings version. */
  catalog: () => Promise<PlanCatalog>;
  /** What a checkout needs. Without it the plans still show, and nothing can be bought. */
  selling: Pick<CheckoutOptions, "dodo" | "returnUrl" | "sessionMinutes"> | undefined;
  /** Optional sync callback used when billing is read after a live subscription's paid period has ended. */
  syncPurchase?: ((target: SyncTarget) => Promise<unknown>) | undefined;
};

export type PlanChoice = {
  /** Unique per purchase. Repeating it returns the same checkout. */
  requestKey: string;
  planKey: string;
  intervalMonths: number;
  /** The owner's verified sign-in address, which becomes the Dodo customer's address. */
  address: string;
};

function planOffer(catalog: PlanCatalog, { planKey, intervalMonths }: PlanChoice): Offer | undefined {
  const plan = catalog.plans.find((item) => item.key === planKey && item.visible);
  const price = plan?.prices.find((item) => item.intervalMonths === intervalMonths);
  if (plan === undefined || price?.dodoProductId === undefined) return undefined;
  return {
    kind: "plan",
    key: plan.key,
    intervalMonths,
    usdCents: price.usdCents,
    taxIncluded: price.taxIncluded,
    credits: plan.monthlyCredits,
    productId: price.dodoProductId,
    settingsVersion: catalog.version,
  };
}

/** Names each field a customer may see, so product IDs, provider cost and margin stay on the server. */
function visiblePlans({ plans }: PlanCatalog) {
  return plans
    .filter((plan) => plan.visible)
    .toSorted((a, b) => a.order - b.order)
    .map(({ key, label, monthlyCredits, prices }) => ({
      key,
      label,
      monthlyCredits,
      prices: prices.map(({ intervalMonths, usdCents, taxIncluded, dodoProductId }) => ({
        intervalMonths,
        usdCents,
        taxIncluded,
        forSale: dodoProductId !== undefined,
      })),
    }));
}

const dueSubscriptionSchema = z.object({
  dodo_subscription_id: z.string(),
  period_end: z.date().nullable(),
});

async function syncIfPeriodEnded(
  options: Pick<CustomerOptions, "database" | "now" | "syncPurchase">,
  tenantId: TenantId | undefined,
): Promise<void> {
  if (tenantId === undefined || options.syncPurchase === undefined) return;
  const now = options.now();
  const [row] = await options.database.withTenant(tenantId, (tx) =>
    tx.execute(
      `SELECT sub.dodo_subscription_id, max(term.ends_at) AS period_end
        FROM app.subscriptions AS sub
        LEFT JOIN app.subscription_terms AS term
          ON term.tenant_id = sub.tenant_id AND term.subscription_id = sub.id
        WHERE sub.tenant_id = app.current_tenant_id() AND sub.ended_at IS NULL
        GROUP BY sub.id, sub.dodo_subscription_id
        LIMIT 1`,
    ),
  );
  if (row === undefined) return;
  const sub = dueSubscriptionSchema.parse(row);
  if (sub.period_end === null || sub.period_end.getTime() <= now.getTime()) {
    await options.syncPurchase({ kind: "subscription", id: sub.dodo_subscription_id });
  }
}

const defaultKept: readonly ("view" | "delete" | "revoke")[] = ["view", "delete", "revoke"];

function toSubscriptionSummary(
  sub: Awaited<ReturnType<typeof readSubscriptionState>>,
  keptActions: PlanCatalog["keptActions"],
) {
  if (
    sub.state === "none" ||
    sub.planKey === undefined ||
    sub.intervalMonths === undefined ||
    sub.monthlyCredits === undefined
  ) {
    return undefined;
  }
  return {
    state: sub.state,
    planKey: sub.planKey,
    intervalMonths: sub.intervalMonths,
    monthlyCredits: sub.monthlyCredits,
    renewalStatus: sub.renewalStatus,
    ...(sub.periodEnd !== undefined ? { periodEnd: sub.periodEnd.toISOString() } : {}),
    ...(sub.graceEndsAt !== undefined ? { graceEndsAt: sub.graceEndsAt.toISOString() } : {}),
    keptActions: [...(keptActions ?? defaultKept)],
  };
}

async function overviewSubscription(
  options: Pick<CustomerOptions, "database" | "onAccessEnded" | "deliverNotices">,
  tenantId: TenantId | undefined,
  catalog: PlanCatalog,
  now: Date,
) {
  if (tenantId === undefined) return undefined;
  const result = await options.database.withTenant(tenantId, async (tx) => {
    const sub = await readSubscriptionState(tx, { graceDays: catalog.graceDays ?? 0, now });
    const queued =
      sub.state === "ended" && sub.subscriptionId !== undefined && options.onAccessEnded !== undefined
        ? await options.onAccessEnded(tx, sub.subscriptionId)
        : false;
    return { sub, queued };
  });
  if (result.queued && options.deliverNotices !== undefined) await options.deliverNotices(tenantId);
  return toSubscriptionSummary(result.sub, catalog.keptActions);
}

async function openCardUpdate(
  options: Pick<CustomerOptions, "database" | "now" | "catalog" | "selling">,
  tenantId: TenantId,
  requestKey: string,
): Promise<CardUpdateResult> {
  if (options.selling === undefined) return { status: "refused", reason: "unavailable" };
  const catalog = await options.catalog();
  const state = await options.database.withTenant(tenantId, (tx) =>
    readSubscriptionState(tx, { graceDays: catalog.graceDays ?? 0, now: options.now() }),
  );
  if (state.state === "none" || state.dodoSubscriptionId === undefined) {
    return { status: "refused", reason: "no_subscription" };
  }
  if (state.state === "ended" || state.endedAt !== null) {
    return { status: "refused", reason: "subscription_ended" };
  }
  const result = await requestPaymentMethodUpdate(options.selling.dodo, {
    subscriptionId: state.dodoSubscriptionId,
    returnUrl: options.selling.returnUrl,
    idempotencyKey: requestKey,
  });
  return result === undefined ? { status: "refused", reason: "unavailable" } : { status: "open", url: result.url };
}

/** What an account owner can see and change about their own billing. */
export function createCustomer(options: CustomerOptions) {
  const { database, now, selling } = options;
  return {
    /** The plans on offer. `salesOpen` is false while nothing can be bought. */
    async overview(tenantId?: TenantId, address?: string) {
      if (tenantId !== undefined && address !== undefined) {
        await syncCustomerAddress({ database, dodo: selling?.dodo }, tenantId, address);
      }
      await syncIfPeriodEnded(options, tenantId);
      const catalog = await options.catalog();
      const subscription = await overviewSubscription(options, tenantId, catalog, now());
      return {
        salesOpen: selling !== undefined && catalog.newSalesAllowed,
        plans: visiblePlans(catalog),
        ...(subscription !== undefined ? { subscription } : {}),
      };
    },
    /** Stores the verified sign-in address for notices and updates Dodo when the account has a customer. */
    syncBillingAddress(tenantId: TenantId, address: string) {
      return syncCustomerAddress({ database, dodo: selling?.dodo }, tenantId, address);
    },
    /** Records what is offered and answers Dodo's payment page for it. It throws when Dodo cannot be reached. */
    async startPlanCheckout(tenantId: TenantId, choice: PlanChoice): Promise<CheckoutResult> {
      const catalog = await options.catalog();
      if (selling === undefined || !catalog.newSalesAllowed) return refused("sales_closed");
      const { requestKey, address, planKey, intervalMonths } = choice;
      return startCheckout({ database, now, ...selling }, tenantId, {
        requestKey,
        address,
        chosen: { kind: "plan", key: planKey, intervalMonths },
        offer: planOffer(catalog, choice),
      });
    },
    /** Opens Dodo's hosted card update page for the tenant's live subscription and returns to billing. */
    updatePaymentMethod: (tenantId: TenantId, input: { requestKey: string }) =>
      openCardUpdate(options, tenantId, input.requestKey),
  };
}
