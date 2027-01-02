import { tenantIdSchema, type TenantId } from "@acme/ids";
import { onTestFinished } from "vitest";
import { startDodo } from "../../../tests/fakes/dodo.ts";
import type { FakeDodoPayment, FakeDodoSubscription } from "../../../tests/fakes/dodo-records.ts";
import { createOperations, type DodoSettings, type PlanCatalog } from "../index.ts";
import type { provisionedAccounts } from "./account-fixture.ts";
import { seedBillingOrder } from "./billing-test-seed.ts";

export const defaultOpsTenantId: TenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000001");

export type DodoPurchaseSeed = {
  orderId: string;
  tenantId: string;
  subId: string;
  payId: string;
  customerId?: string;
  email?: string;
  name?: string;
  productId?: string;
  amount?: number;
  start: Date;
  end: Date;
  payStatus?: FakeDodoPayment["status"];
  subStatus?: FakeDodoSubscription["status"];
  cancelAtPeriodEnd?: boolean;
  refunds?: FakeDodoPayment["refunds"];
  disputes?: FakeDodoPayment["disputes"];
};

function buildCustomer(input: DodoPurchaseSeed) {
  return {
    customer_id: input.customerId ?? `cus_${input.subId}`,
    email: input.email ?? "buyer@example.com",
    name: input.name ?? "Buyer",
  };
}

function buildPurchaseSub(
  input: DodoPurchaseSeed,
  customer: FakeDodoPayment["customer"],
  productId: string,
  metadata: FakeDodoPayment["metadata"],
): FakeDodoSubscription {
  const startIso = input.start.toISOString();
  return {
    subscription_id: input.subId,
    product_id: productId,
    customer,
    status: input.subStatus ?? "active",
    cancel_at_next_billing_date: input.cancelAtPeriodEnd ?? false,
    previous_billing_date: startIso,
    next_billing_date: input.end.toISOString(),
    created_at: startIso,
    metadata,
  };
}

/** Stores a matching fake Dodo subscription and payment pair for sync tests. */
export function putDodoPurchase(dodo: Awaited<ReturnType<typeof startDodo>>, input: DodoPurchaseSeed): void {
  const productId = input.productId ?? "starter-1";
  const metadata = { order_id: input.orderId, tenant_id: input.tenantId };
  const customer = buildCustomer(input);
  dodo.records.subscriptions.set(input.subId, buildPurchaseSub(input, customer, productId, metadata));
  putDodoPayment(dodo, {
    paymentId: input.payId,
    subscriptionId: input.subId,
    customer,
    productId,
    amount: input.amount ?? 1500,
    status: input.payStatus ?? "succeeded",
    createdAt: input.start,
    metadata,
    refunds: input.refunds ?? [],
    disputes: input.disputes ?? [],
  });
}

export const starterCatalog: PlanCatalog = {
  version: 1,
  newSalesAllowed: true,
  graceDays: 7,
  plans: [
    {
      key: "starter",
      label: "Starter",
      visible: true,
      order: 1,
      monthlyCredits: 300,
      prices: [
        { intervalMonths: 1, usdCents: 1500, taxIncluded: false, dodoProductId: "starter-1" },
        { intervalMonths: 12, usdCents: 14_400, taxIncluded: false, dodoProductId: "starter-12" },
      ],
    },
  ],
};

/** Starts a local fake Dodo, clock, and operations handle anchored at the given date. */
export async function createOpsClockEnv(
  database: Awaited<ReturnType<ReturnType<typeof provisionedAccounts>>>["database"],
  anchor: Date,
  options: { dodoOverrides?: Partial<DodoSettings>; graceDays?: number; operationsTenantId?: TenantId } = {},
) {
  const dodo = await startDodo();
  onTestFinished(() => dodo.close());
  let current = anchor;
  const clock = {
    set: (date: Date) => {
      current = date;
    },
    now: () => current,
  };
  const dodoOptions: DodoSettings = { ...dodo.options, ...options.dodoOverrides };
  const ops = createOperations({
    database,
    operationsTenantId: options.operationsTenantId ?? defaultOpsTenantId,
    dodo: dodoOptions,
    deadlineMs: dodoOptions.deadlineMs,
    now: clock.now,
    ...(options.graceDays !== undefined ? { graceDays: options.graceDays } : {}),
  });
  return { dodo, dodoOptions, clock, ops };
}

type DodoPaymentSeed = {
  paymentId: string;
  subscriptionId: string | null;
  customer: FakeDodoPayment["customer"];
  productId?: string;
  amount?: number;
  status?: FakeDodoPayment["status"];
  createdAt: Date;
  metadata: FakeDodoPayment["metadata"];
  refunds?: FakeDodoPayment["refunds"];
  disputes?: FakeDodoPayment["disputes"];
};

/** Stores a single fake Dodo payment record. */
export function putDodoPayment(dodo: Awaited<ReturnType<typeof startDodo>>, input: DodoPaymentSeed): void {
  dodo.records.payments.set(input.paymentId, {
    payment_id: input.paymentId,
    subscription_id: input.subscriptionId,
    ...(input.productId !== undefined ? { product_cart: [{ product_id: input.productId, quantity: 1 }] } : {}),
    customer: input.customer,
    total_amount: input.amount ?? 1500,
    tax: 0,
    currency: "USD",
    status: input.status ?? "succeeded",
    created_at: input.createdAt.toISOString(),
    metadata: input.metadata,
    refunds: input.refunds ?? [],
    disputes: input.disputes ?? [],
  });
}

type SubAccountSetup = {
  openAccount: ReturnType<typeof provisionedAccounts>;
  anchor: Date;
  end: Date;
  requestKey: string;
  subId: string;
  payId: string;
  intervalMonths?: 1 | 12;
  productId?: string;
  amount?: number;
  cancelAtPeriodEnd?: boolean;
  subStatus?: FakeDodoSubscription["status"];
  dodoOverrides?: Partial<DodoSettings>;
  graceDays?: number;
};

async function seedAndSyncSub(
  deps: {
    database: Awaited<ReturnType<ReturnType<typeof provisionedAccounts>>>["database"];
    dodo: Awaited<ReturnType<typeof startDodo>>;
    ops: ReturnType<typeof createOperations>;
    tenantId: TenantId;
  },
  input: SubAccountSetup,
) {
  const productId = input.productId ?? (input.intervalMonths === 12 ? "starter-12" : "starter-1");
  const amount = input.amount ?? (input.intervalMonths === 12 ? 14_400 : 1500);
  const orderId = await seedBillingOrder(deps.database, deps.tenantId, {
    requestKey: input.requestKey,
    intervalMonths: input.intervalMonths ?? 1,
    usdCents: amount,
    productId,
    createdAt: input.anchor,
  });
  putDodoPurchase(deps.dodo, {
    orderId,
    tenantId: deps.tenantId,
    subId: input.subId,
    payId: input.payId,
    productId,
    amount,
    start: input.anchor,
    end: input.end,
    ...(input.cancelAtPeriodEnd !== undefined ? { cancelAtPeriodEnd: input.cancelAtPeriodEnd } : {}),
    ...(input.subStatus !== undefined ? { subStatus: input.subStatus } : {}),
  });
  await deps.ops.syncPurchase({ kind: "payment", id: input.payId });
  return orderId;
}

/** Provisions an account, starts a local fake Dodo, seeds an order + purchase, and syncs it. */
export async function setupSyncedSubscriber(input: SubAccountSetup) {
  const { tenantId, label, database } = await input.openAccount(input.anchor);
  const env = await createOpsClockEnv(database, input.anchor, {
    ...(input.dodoOverrides !== undefined ? { dodoOverrides: input.dodoOverrides } : {}),
    ...(input.graceDays !== undefined ? { graceDays: input.graceDays } : {}),
  });
  const orderId = await seedAndSyncSub({ database, dodo: env.dodo, ops: env.ops, tenantId }, input);
  return { tenantId, label, database, ...env, orderId, subId: input.subId, payId: input.payId };
}
