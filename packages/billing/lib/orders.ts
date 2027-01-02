import type { TenantTransaction } from "@acme/db";
import { z } from "zod";
import { bigintSchema } from "./pricing.ts";

/** What the customer was offered. An order keeps these terms whatever the catalog says later. */
export type Offer =
  | {
      kind: "plan";
      /** The plan's key in the catalog. */
      key: string;
      intervalMonths: number;
      usdCents: number;
      taxIncluded: boolean;
      /** Credits per month for a plan. */
      credits: number;
      productId: string;
      settingsVersion: number;
    }
  | {
      kind: "pack";
      /** The pack's key in the catalog. */
      key: string;
      validDays: number;
      usdCents: number;
      taxIncluded: boolean;
      credits: number;
      productId: string;
      settingsVersion: number;
    };

/** Shared column shape for `app.billing_orders` term reads across orders, upgrades, and sync. */
const billingOrderBaseShape = {
  id: z.string(),
  kind: z.enum(["plan", "pack", "upgrade"]),
  offer_key: z.string(),
  interval_months: bigintSchema.nullable(),
  dodo_product_id: z.string(),
  dodo_request_key: z.string(),
  status: z.enum(["open", "paid", "closed"]),
  created_at: z.date(),
};

/** Full billing order term row used when recording upgrades or syncing purchases. */
export const orderTermsSchema = z.object({
  ...billingOrderBaseShape,
  valid_days: bigintSchema.nullable(),
  usd_cents: bigintSchema,
  tax_included: z.boolean(),
  credits: bigintSchema,
  settings_version: bigintSchema,
});
export type OrderTerms = z.infer<typeof orderTermsSchema>;

/** SQL column list matching `orderTermsSchema`. */
export const orderTermsColumns = `id, kind, offer_key, interval_months, valid_days, usd_cents, tax_included, credits,
  dodo_product_id, settings_version, dodo_request_key, status, created_at`;

const orderSchema = z
  .object({
    ...billingOrderBaseShape,
    valid_days: bigintSchema.nullable(),
    checkout_url: z.string().nullable(),
    expires_at: z.date(),
  })
  .transform((row) => ({
    id: row.id,
    kind: row.kind,
    key: row.offer_key,
    intervalMonths: row.interval_months ?? undefined,
    validDays: row.valid_days ?? undefined,
    productId: row.dodo_product_id,
    dodoRequestKey: row.dodo_request_key,
    checkoutUrl: row.checkout_url ?? undefined,
    status: row.status,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  }));
export type Order = z.infer<typeof orderSchema>;

const columns = `id, kind, offer_key, interval_months, valid_days, dodo_product_id, dodo_request_key, checkout_url, status,
  created_at, expires_at`;

export async function findOrder(tx: TenantTransaction, requestKey: string): Promise<Order | undefined> {
  const [row] = await tx.execute(
    `SELECT ${columns} FROM app.billing_orders WHERE tenant_id = app.current_tenant_id() AND request_key = $1`,
    [requestKey],
  );
  return row === undefined ? undefined : orderSchema.parse(row);
}

/** Records the offer before Dodo hears of it. The caller holds the account lock and found no order for the key. */
export async function insertOrder(
  tx: TenantTransaction,
  offer: Offer,
  { requestKey, now, minutes }: { requestKey: string; now: Date; minutes: number },
): Promise<Order> {
  const [row] = await tx.execute(
    `INSERT INTO app.billing_orders
        (tenant_id, request_key, kind, offer_key, interval_months, valid_days, usd_cents, tax_included, credits,
          dodo_product_id, settings_version, created_at, expires_at)
      VALUES (app.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::timestamptz,
        $11::timestamptz + make_interval(mins => $12::integer))
      RETURNING ${columns}`,
    [
      requestKey,
      offer.kind,
      offer.key,
      offer.kind === "plan" ? offer.intervalMonths : null,
      offer.kind === "pack" ? offer.validDays : null,
      offer.usdCents,
      offer.taxIncluded,
      offer.credits,
      offer.productId,
      offer.settingsVersion,
      now,
      minutes,
    ],
  );
  return orderSchema.parse(row);
}

/** Stores the order's checkout, or closes the order when Dodo gave none. The first result stays. */
export async function settleCheckout(
  tx: TenantTransaction,
  orderId: string,
  session: { id: string; url: string } | undefined,
  now: Date,
): Promise<void> {
  const unopened =
    "tenant_id = app.current_tenant_id() AND id = $1 AND status = 'open' AND dodo_session_id IS NULL";
  if (session === undefined) {
    await tx.execute(`UPDATE app.billing_orders SET status = 'closed', settled_at = $2 WHERE ${unopened}`, [
      orderId,
      now,
    ]);
    return;
  }
  await tx.execute(`UPDATE app.billing_orders SET dodo_session_id = $2, checkout_url = $3 WHERE ${unopened}`, [
    orderId,
    session.id,
    session.url,
  ]);
}
