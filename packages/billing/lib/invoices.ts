import type { Database } from "@acme/db";
import { ValidationFailure } from "@acme/errors";
import type { TenantId } from "@acme/ids";
import { z } from "zod";
import { safeDodoId } from "./dodo-records.ts";
import { bigintSchema } from "./pricing.ts";

export { fetchInvoicePdf, type InvoicePdfResult } from "./invoices-pdf.ts";

export const defaultInvoicesPageSize = 25;

const invoiceStatusSchema = z.enum(["paid", "refunded", "partially_refunded", "failed", "pending", "cancelled"]);
export type InvoiceStatus = z.infer<typeof invoiceStatusSchema>;

const invoiceItemSchema = z.strictObject({
  kind: z.enum(["plan", "pack", "upgrade"]),
  key: z.string().min(1),
  intervalMonths: z.int().positive().optional(),
});

const invoiceEntrySchema = z.strictObject({
  id: z.string().min(1).max(200).refine(safeDodoId),
  date: z.iso.datetime(),
  item: invoiceItemSchema,
  totalCents: z.int().nonnegative(),
  taxCents: z.int().nonnegative().nullable(),
  currency: z.string().length(3),
  status: invoiceStatusSchema,
  refundStatus: z.enum(["partial", "full"]).optional(),
  disputeStatus: z.string().min(1).max(64).optional(),
  canDownloadInvoice: z.boolean(),
});
export type InvoiceEntry = z.infer<typeof invoiceEntrySchema>;

export type InvoicePage = {
  entries: InvoiceEntry[];
  next?: string | undefined;
};

export type InvoicePaymentLookup = {
  paymentId: string;
  status: InvoiceStatus;
  canDownloadInvoice: boolean;
};

const invoiceRowSchema = z.object({
  dodo_payment_id: z.string().min(1).max(200).refine(safeDodoId),
  total_cents: bigintSchema.pipe(z.int().nonnegative()),
  tax_cents: bigintSchema.pipe(z.int().nonnegative()).nullable(),
  currency: z.string().length(3),
  status: z.string().min(1).max(64),
  refund_status: z.enum(["partial", "full"]).nullable(),
  dispute_status: z.string().min(1).max(64).nullable(),
  charged_at: z.date(),
  order_kind: z.enum(["plan", "pack", "upgrade"]),
  offer_key: z.string().min(1).max(255),
  order_interval_months: bigintSchema.pipe(z.int().positive()).nullable(),
  term_plan_key: z.string().min(1).max(255).nullable(),
  term_interval_months: bigintSchema.pipe(z.int().positive()).nullable(),
});

const paymentLookupRowSchema = z.object({
  dodo_payment_id: z.string().min(1).max(200).refine(safeDodoId),
  status: z.string().min(1).max(64),
  refund_status: z.enum(["partial", "full"]).nullable(),
});

const limitSchema = z.int().min(1).max(100);

function normalizeInvoiceStatus(status: string, refundStatus: "partial" | "full" | null): InvoiceStatus {
  if (refundStatus === "full") return "refunded";
  if (refundStatus === "partial") return "partially_refunded";
  if (status === "succeeded") return "paid";
  if (status === "failed") return "failed";
  if (status === "cancelled") return "cancelled";
  return "pending";
}

function isDownloadableStatus(status: InvoiceStatus): boolean {
  return status === "paid" || status === "refunded" || status === "partially_refunded";
}

function toInvoiceEntry(row: z.infer<typeof invoiceRowSchema>): InvoiceEntry {
  const status = normalizeInvoiceStatus(row.status, row.refund_status);
  const intervalMonths = row.term_interval_months ?? row.order_interval_months ?? undefined;
  return {
    id: row.dodo_payment_id,
    date: row.charged_at.toISOString(),
    item: {
      kind: row.order_kind,
      key: row.term_plan_key ?? row.offer_key,
      ...(intervalMonths !== undefined ? { intervalMonths } : {}),
    },
    totalCents: row.total_cents,
    taxCents: row.tax_cents,
    currency: row.currency.toUpperCase(),
    status,
    ...(row.refund_status !== null ? { refundStatus: row.refund_status } : {}),
    ...(row.dispute_status !== null ? { disputeStatus: row.dispute_status } : {}),
    canDownloadInvoice: isDownloadableStatus(status),
  };
}

function parseInvoicePageInput(page: { limit?: number | undefined; before?: string | undefined }) {
  const parsedLimit = limitSchema.safeParse(page.limit ?? defaultInvoicesPageSize);
  if (!parsedLimit.success) throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["limit"] });
  if (page.before !== undefined && !safeDodoId(page.before)) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["before"] });
  }
  return { limit: parsedLimit.data, before: page.before ?? null };
}

const listInvoicesSql = `
  SELECT p.dodo_payment_id, p.total_cents, p.tax_cents, p.currency, p.status,
      p.refund_status, p.dispute_status, p.charged_at, o.kind AS order_kind, o.offer_key,
      o.interval_months AS order_interval_months, t.plan_key AS term_plan_key,
      t.interval_months AS term_interval_months
    FROM app.payments AS p
    JOIN app.billing_orders AS o ON o.tenant_id = p.tenant_id AND o.id = p.order_id
    LEFT JOIN app.subscription_terms AS t ON t.tenant_id = p.tenant_id AND t.dodo_payment_id = p.dodo_payment_id
    WHERE p.tenant_id = app.current_tenant_id()
      AND (
        $1::text IS NULL OR EXISTS (
          SELECT 1 FROM app.payments AS cursor_pay
          WHERE cursor_pay.tenant_id = app.current_tenant_id()
            AND cursor_pay.dodo_payment_id = $1::text
            AND (p.charged_at, p.dodo_payment_id) < (cursor_pay.charged_at, cursor_pay.dodo_payment_id)
        )
      )
    ORDER BY p.charged_at DESC, p.dodo_payment_id DESC
    LIMIT $2`;

/**
 * Lists one page of the tenant's payments and refunds, newest first. Never exposes Dodo URLs, keys, product IDs,
 * or customer email addresses.
 */
export async function listInvoices(
  database: Pick<Database, "withTenant">,
  tenantId: TenantId,
  page: { limit?: number | undefined; before?: string | undefined } = {},
): Promise<InvoicePage> {
  const { limit, before } = parseInvoicePageInput(page);
  const rows = await database.withTenant(tenantId, (tx) => tx.execute(listInvoicesSql, [before, limit + 1]));
  const entries = rows.slice(0, limit).map((row) => toInvoiceEntry(invoiceRowSchema.parse(row)));
  const next = rows.length > limit ? entries.at(-1)?.id : undefined;
  return next === undefined ? { entries } : { entries, next };
}

/**
 * Looks up a payment strictly within the given tenant. Returns `undefined` for missing payments, invalid IDs,
 * and payments owned by another tenant so the API answers one identical 404.
 */
export async function readPaymentForInvoice(
  database: Pick<Database, "withTenant">,
  tenantId: TenantId,
  paymentId: string,
): Promise<InvoicePaymentLookup | undefined> {
  if (!safeDodoId(paymentId)) return undefined;
  const [row] = await database.withTenant(tenantId, (tx) =>
    tx.execute(
      `SELECT dodo_payment_id, status, refund_status
        FROM app.payments
        WHERE tenant_id = app.current_tenant_id() AND dodo_payment_id = $1
        LIMIT 1`,
      [paymentId],
    ),
  );
  if (row === undefined) return undefined;
  const parsed = paymentLookupRowSchema.parse(row);
  const status = normalizeInvoiceStatus(parsed.status, parsed.refund_status);
  return {
    paymentId: parsed.dodo_payment_id,
    status,
    canDownloadInvoice: isDownloadableStatus(status),
  };
}
