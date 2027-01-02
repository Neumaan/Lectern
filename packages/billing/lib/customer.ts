import type { Database } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { z } from "zod";
import { previewAnnualUpgrade, startAnnualUpgrade, type AnnualUpgradeChoice } from "./annual-upgrade.ts";
import { toggleCancellation } from "./cancellation.ts";
import { openCardUpdate, type CardUpdateResult } from "./card-update.ts";
import { refused, startCheckout, type CheckoutOptions, type CheckoutResult } from "./checkout.ts";
import { syncCustomerAddress } from "./dodo-customer.ts";
import type { PlanCatalog } from "./catalog-types.ts";
import { listCustomerPayments } from "./dodo-records.ts";
import { listInvoices } from "./invoices.ts";
import { readOrderStatus, type OrderStatus } from "./order-status.ts";
import type { Offer } from "./orders.ts";
import {
  previewMonthlyUpgrade,
  startMonthlyUpgrade,
  type MonthlyUpgradeChoice,
  type UpgradePreviewChoice,
} from "./plan-changes.ts";
import {
  readPendingChange,
  removePendingChange,
  scheduleRenewalChange,
  type RenewalChangeChoice,
} from "./renewal-changes.ts";
import { readSubscriptionState } from "./subscription-state.ts";
import type { AccessEndedNotifier, SyncTarget } from "./sync.ts";
import { readCustomerCredits, toSubscriptionSummary } from "./customer-credits.ts";
import { readWallet } from "./wallet.ts";

export type { CardUpdateResult, OrderStatus, PlanCatalog };

export type CustomerOptions = Pick<AccessEndedNotifier, "onAccessEnded" | "deliverNotices"> & {
  database: Pick<Database, "withTenant">;
  now: () => Date;
  /** The catalog of the active published settings version. */
  catalog: () => Promise<PlanCatalog>;
  /** What a checkout needs. Without it the plans still show, and nothing can be bought. */
  selling:
    | (Pick<CheckoutOptions, "dodo" | "returnUrl" | "sessionMinutes"> & { cardReturnUrl?: string | undefined })
    | undefined;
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

export type PackChoice = {
  /** Unique per purchase. Repeating it returns the same checkout. */
  requestKey: string;
  packKey: string;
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

function packOffer(catalog: PlanCatalog, packKey: string): Offer | undefined {
  const pack = (catalog.packs ?? []).find((item) => item.key === packKey && item.visible);
  if (pack?.dodoProductId === undefined) return undefined;
  return {
    kind: "pack",
    key: pack.key,
    validDays: pack.validDays,
    usdCents: pack.usdCents,
    taxIncluded: pack.taxIncluded,
    credits: pack.credits,
    productId: pack.dodoProductId,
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

function visiblePacks({ packs = [] }: PlanCatalog) {
  return packs
    .filter((pack) => pack.visible)
    .toSorted((a, b) => a.order - b.order)
    .map(({ key, label, credits, usdCents, taxIncluded, validDays, dodoProductId }) => ({
      key,
      label,
      credits,
      usdCents,
      taxIncluded,
      validDays,
      forSale: dodoProductId !== undefined,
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

async function overviewState(
  options: Pick<CustomerOptions, "database" | "onAccessEnded" | "deliverNotices">,
  tenantId: TenantId | undefined,
  catalog: PlanCatalog,
  now: Date,
) {
  if (tenantId === undefined) return { subscription: undefined, credits: undefined };
  const result = await options.database.withTenant(tenantId, async (tx) => {
    const sub = await readSubscriptionState(tx, { graceDays: catalog.graceDays ?? 0, now });
    const queued =
      sub.state === "ended" && sub.subscriptionId !== undefined && options.onAccessEnded !== undefined
        ? await options.onAccessEnded(tx, sub.subscriptionId)
        : false;
    const wallet = await readWallet(tx, now);
    const pendingChange = await readPendingChange(tx);
    return { sub, queued, available: wallet.available, pendingChange };
  });
  if (result.queued && options.deliverNotices !== undefined) await options.deliverNotices(tenantId);
  return {
    subscription: toSubscriptionSummary(result.sub, catalog.keptActions),
    pendingChange: result.pendingChange,
    credits: result.available > 0 ? { available: result.available, usable: result.sub.paidAccess } : undefined,
  };
}

async function startOfferCheckout(
  options: CustomerOptions,
  tenantId: TenantId,
  request: Omit<Parameters<typeof startCheckout>[2], "offer"> & {
    resolveOffer: (catalog: PlanCatalog) => Parameters<typeof startCheckout>[2]["offer"];
    paidAccess?: boolean;
  },
): Promise<CheckoutResult> {
  const catalog = await options.catalog();
  if (options.selling === undefined || !catalog.newSalesAllowed) return refused("sales_closed");
  return startCheckout({ database: options.database, now: options.now, ...options.selling }, tenantId, {
    requestKey: request.requestKey,
    address: request.address,
    chosen: request.chosen,
    offer: request.resolveOffer(catalog),
    ...(request.paidAccess ? { requirePaidAccess: { graceDays: catalog.graceDays ?? 0 } } : {}),
  });
}

async function readOverview(options: CustomerOptions, tenantId?: TenantId, address?: string) {
  if (tenantId !== undefined && address !== undefined) {
    await syncCustomerAddress({ database: options.database, dodo: options.selling?.dodo }, tenantId, address);
  }
  await syncIfPeriodEnded(options, tenantId);
  const catalog = await options.catalog();
  const { subscription, pendingChange, credits } = await overviewState(options, tenantId, catalog, options.now());
  return {
    salesOpen: options.selling !== undefined && catalog.newSalesAllowed,
    plans: visiblePlans(catalog),
    packs: visiblePacks(catalog),
    ...(subscription !== undefined ? { subscription } : {}),
    ...(pendingChange !== undefined ? { pendingChange } : {}),
    ...(credits !== undefined ? { credits } : {}),
  };
}

function orderStatusOptions(options: CustomerOptions) {
  const { selling } = options;
  return {
    ...options,
    ...(selling !== undefined
      ? {
          deadlineMs: selling.dodo.deadlineMs,
          listCustomerPayments: (customerId: string, signal: AbortSignal) =>
            listCustomerPayments(selling.dodo, customerId, signal),
        }
      : {}),
  };
}

function buildCheckoutActions(options: CustomerOptions) {
  return {
    /** Records what is offered and answers Dodo's payment page for it. It throws when Dodo cannot be reached. */
    startPlanCheckout: (tenantId: TenantId, choice: PlanChoice) =>
      startOfferCheckout(options, tenantId, {
        requestKey: choice.requestKey,
        address: choice.address,
        chosen: { kind: "plan", key: choice.planKey, intervalMonths: choice.intervalMonths },
        resolveOffer: (catalog) => planOffer(catalog, choice),
      }),
    /** Records a credit pack offer for an owner with paid access and answers Dodo's payment page for it. */
    startPackCheckout: (tenantId: TenantId, choice: PackChoice) =>
      startOfferCheckout(options, tenantId, {
        requestKey: choice.requestKey,
        address: choice.address,
        chosen: { kind: "pack", key: choice.packKey },
        resolveOffer: (catalog) => packOffer(catalog, choice.packKey),
        paidAccess: true,
      }),
  };
}

/** What an account owner can see and change about their own billing. */
export function createCustomer(options: CustomerOptions) {
  const { database, selling } = options;
  const toggle = (cancelAtPeriodEnd: boolean) => (tenantId: TenantId, choice: { requestKey: string }) =>
    toggleCancellation(options, tenantId, { cancelAtPeriodEnd, requestKey: choice.requestKey });
  return {
    overview: (tenantId?: TenantId, address?: string) => readOverview(options, tenantId, address),
    credits: (tenantId: TenantId, page: { limit?: number | undefined; before?: string | undefined } = {}) =>
      readCustomerCredits(options, tenantId, page),
    invoices: (tenantId: TenantId, page: { limit?: number | undefined; before?: string | undefined } = {}) =>
      listInvoices(database, tenantId, page),
    orderStatus: (tenantId: TenantId, orderId: string) =>
      readOrderStatus(orderStatusOptions(options), tenantId, orderId),
    previewUpgrade: (tenantId: TenantId, choice: UpgradePreviewChoice) =>
      previewMonthlyUpgrade(options, tenantId, choice),
    startUpgrade: (tenantId: TenantId, choice: MonthlyUpgradeChoice) =>
      startMonthlyUpgrade(options, tenantId, choice),
    previewAnnualUpgrade: (tenantId: TenantId, choice: UpgradePreviewChoice) =>
      previewAnnualUpgrade(options, tenantId, choice),
    startAnnualUpgrade: (tenantId: TenantId, choice: AnnualUpgradeChoice) =>
      startAnnualUpgrade(options, tenantId, choice),
    scheduleRenewalChange: (tenantId: TenantId, choice: RenewalChangeChoice) =>
      scheduleRenewalChange(options, tenantId, choice),
    removePendingChange: (tenantId: TenantId, input: { requestKey: string }) =>
      removePendingChange(options, tenantId, input.requestKey),
    syncBillingAddress: (tenantId: TenantId, address: string) =>
      syncCustomerAddress({ database, dodo: selling?.dodo }, tenantId, address),
    ...buildCheckoutActions(options),
    updatePaymentMethod: (tenantId: TenantId, input: { requestKey: string }) =>
      openCardUpdate(options, tenantId, input.requestKey),
    cancelSubscription: toggle(true),
    undoCancellation: toggle(false),
  };
}
