import type { TenantTransaction } from "@acme/db";
import { ValidationFailure } from "@acme/errors";
import type { TenantId } from "@acme/ids";
import { z } from "zod";
import { lockAccount } from "./accounts.ts";
import { ensureCustomer, type DodoWriter } from "./dodo-customer.ts";
import { changeDodo } from "./dodo-client.ts";
import { findOrder, insertOrder, settleCheckout, type Offer, type Order } from "./orders.ts";
import { readSubscriptionState } from "./subscription-state.ts";

export type CheckoutResult =
  | { status: "open"; url: string; orderId: string }
  | {
      status: "refused";
      /** `checkout_closed` means that this request key is used up, so buying needs a new one. */
      reason: "sales_closed" | "not_for_sale" | "checkout_closed" | "paid_access_required" | "pending_purchase";
    };

export type CheckoutOptions = DodoWriter & {
  /** Where Dodo sends the customer after paying, and when going back without paying. */
  returnUrl: string;
  /** How long a checkout can be paid. At most 23 hours, so that Dodo still knows the order's key on any retry. */
  sessionMinutes: number;
};

export type CheckoutRequest = {
  /** Unique per purchase. Repeating it returns the same checkout. */
  requestKey: string;
  /** The verified sign-in address. It is used only to create the account's Dodo customer. */
  address: string;
  /** What the customer chose, to recognize a key that is reused for something else. */
  chosen: { kind: "plan"; key: string; intervalMonths: number } | { kind: "pack"; key: string };
  /** The terms to offer for it, or `undefined` when it is not for sale. */
  offer: Offer | undefined;
  /** When set, refuse the checkout unless the account currently has paid access. */
  requirePaidAccess?: { graceDays: number } | undefined;
};

export const refused = (reason: Extract<CheckoutResult, { status: "refused" }>["reason"]): CheckoutResult => ({
  status: "refused",
  reason,
});

function assertSameChoice(order: Order, chosen: CheckoutRequest["chosen"]) {
  const same =
    order.kind === chosen.kind &&
    order.key === chosen.key &&
    (chosen.kind === "pack" || order.intervalMonths === chosen.intervalMonths);
  if (!same) throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["requestKey"] });
}

/** The checkout an order already has, a refusal once it can no longer be paid, or `undefined` to open one. */
function currentResult(order: Order, now: Date): CheckoutResult | undefined {
  if (order.status !== "open" || now >= order.expiresAt) return refused("checkout_closed");
  return order.checkoutUrl === undefined
    ? undefined
    : { status: "open", url: order.checkoutUrl, orderId: order.id };
}

/** Finds or records the order under the account lock, so parallel requests with one key share one order. */
async function placeOrder(
  tx: TenantTransaction,
  { requestKey, chosen, offer, requirePaidAccess }: CheckoutRequest,
  { now, sessionMinutes }: { now: Date; sessionMinutes: number },
) {
  const { customerId } = await lockAccount(tx);
  const first = await findOrder(tx, requestKey);
  if (first !== undefined) {
    assertSameChoice(first, chosen);
    return { order: first, customerId };
  }
  if (chosen.kind === "plan") {
    const [pending] = await tx.execute(
      `SELECT o.id FROM app.billing_orders AS o WHERE o.tenant_id = app.current_tenant_id()
        AND o.kind IN ('plan', 'upgrade') AND o.status = 'open'
        AND COALESCE((SELECT p.status FROM app.payments AS p WHERE p.tenant_id = o.tenant_id
          AND p.order_id = o.id ORDER BY (p.status = 'succeeded') DESC, p.charged_at DESC LIMIT 1),
          'processing') NOT IN ('failed', 'cancelled') LIMIT 1`,
    );
    if (pending !== undefined) return { refused: "pending_purchase" as const };
  }
  if (requirePaidAccess !== undefined) {
    const state = await readSubscriptionState(tx, { graceDays: requirePaidAccess.graceDays, now });
    if (!state.paidAccess) return { refused: "paid_access_required" as const };
  }
  if (offer === undefined) return { refused: "not_for_sale" as const };
  const order = await insertOrder(tx, offer, { requestKey, now, minutes: sessionMinutes });
  return { order, customerId };
}

function sessionSchema(checkoutOrigin: string) {
  const { origin } = new URL(checkoutOrigin);
  const isDodoPage = (value: string) => {
    const url = new URL(value);
    return url.protocol === "https:" && url.origin === origin;
  };
  return z
    .object({
      session_id: z.string().min(1).max(255),
      checkout_url: z.url({ abort: true }).max(2_048).refine(isDodoPage),
    })
    .transform((session) => ({ id: session.session_id, url: session.checkout_url }));
}

/**
 * Opens the order's payment page. The body comes from the order alone, because Dodo refuses a key that returns with
 * another body. The currency is fixed, so a business setting cannot turn on automatic conversion.
 * Source: https://docs.dodopayments.com/api-reference/checkout-sessions/create.md
 */
function createSession(
  { dodo, returnUrl }: CheckoutOptions,
  tenantId: TenantId,
  order: Order,
  customerId: string,
) {
  return changeDodo(dodo, {
    method: "POST",
    path: "/checkouts",
    idempotencyKey: order.dodoRequestKey,
    schema: sessionSchema(dodo.checkoutOrigin),
    json: {
      product_cart: [{ product_id: order.productId, quantity: 1 }],
      customer: { customer_id: customerId },
      billing_currency: "USD",
      return_url: returnUrl,
      cancel_url: returnUrl,
      session_expires_in_minutes: (order.expiresAt.getTime() - order.createdAt.getTime()) / 60_000,
      metadata: { order_id: order.id, tenant_id: tenantId },
      feature_flags: {
        allow_currency_selection: false,
        allow_customer_editing_email: false,
        allow_discount_code: false,
      },
    },
  });
}

/**
 * Stores the order, then opens its payment page. No transaction is open during a call to Dodo. After a failure the
 * same request key continues where the last attempt stopped.
 */
export async function startCheckout(
  options: CheckoutOptions,
  tenantId: TenantId,
  request: CheckoutRequest,
): Promise<CheckoutResult> {
  const { database, now, sessionMinutes } = options;
  const placed = await database.withTenant(tenantId, (tx) =>
    placeOrder(tx, request, { now: now(), sessionMinutes }),
  );
  if ("refused" in placed) return refused(placed.refused);
  const current = currentResult(placed.order, now());
  if (current !== undefined) return current;
  const customerId = placed.customerId ?? (await ensureCustomer(options, tenantId, request.address));
  const session = await createSession(options, tenantId, placed.order, customerId);
  const settled = await database.withTenant(tenantId, async (tx) => {
    await settleCheckout(tx, placed.order.id, session, now());
    return findOrder(tx, request.requestKey);
  });
  return (settled && currentResult(settled, now())) ?? refused("checkout_closed");
}
