import { oc } from "@orpc/contract";
import { z } from "zod";
import {
  billingPath,
  httpsUrlSchema,
  nonNegativeIntSchema,
  pendingRenewalChangeSchema,
  planKeySchema,
  positiveIntSchema,
  renewalChangeContract,
  requestKeyInputSchema,
  requestPlanChoiceInputSchema,
  upgradeContract,
} from "./billing-changes.ts";
import { serviceContractErrors } from "./config-contract.ts";
import { contractErrors } from "./errors.ts";

const overviewPath = `${billingPath}/overview` as const;
const creditsPath = `${billingPath}/credits` as const;
const invoicesPath = `${billingPath}/invoices` as const;

/** Billing procedures that change nothing. Any other billing path counts as an account write. */
export const billingReadPaths: readonly string[] = [overviewPath, creditsPath, invoicesPath];
export const defaultHistoryPageSize = 25;

const safeRecordIdSchema = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[\w-]+$/u);
const currencyCodeSchema = z.string().length(3);
const invoiceStatusSchema = z.enum(["paid", "refunded", "partially_refunded", "failed", "pending", "cancelled"]);
const invoiceRefundStatusSchema = z.enum(["partial", "full"]);
const invoiceDisputeStatusSchema = z.string().min(1).max(64);

// Strict, so a product ID, provider cost or margin added upstream fails here instead of reaching a browser.
const planPriceSchema = z.strictObject({
  intervalMonths: positiveIntSchema,
  usdCents: positiveIntSchema,
  taxIncluded: z.boolean(),
  forSale: z.boolean(),
});
const visiblePlanSchema = z.strictObject({
  key: z.string().min(1),
  label: z.string().min(1),
  monthlyCredits: positiveIntSchema,
  prices: z.array(planPriceSchema).min(1),
});
const visiblePackSchema = z.strictObject({
  key: z.string().min(1),
  label: z.string().min(1),
  credits: positiveIntSchema,
  usdCents: positiveIntSchema,
  taxIncluded: z.boolean(),
  validDays: positiveIntSchema,
  forSale: z.boolean(),
});

/** The browser makes one key per purchase and repeats it after a failure, so a retry opens the same checkout. */
const planCheckoutInputSchema = requestPlanChoiceInputSchema;
const packCheckoutInputSchema = z.strictObject({
  requestKey: z.uuid(),
  packKey: planKeySchema,
});
/** `checkout_closed` means that this request key is used up. The next attempt needs a new one. */
const checkoutRefusalSchema = z.enum([
  "sales_closed",
  "not_for_sale",
  "checkout_closed",
  "paid_access_required",
  "pending_purchase",
]);
export type CheckoutRefusal = z.infer<typeof checkoutRefusalSchema>;
const checkoutOutputSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("open"), url: httpsUrlSchema, orderId: z.uuid() }),
  z.strictObject({ status: z.literal("refused"), reason: checkoutRefusalSchema }),
]);

const subscriptionSummarySchema = z.strictObject({
  state: z.enum(["active", "ending", "grace", "ended"]),
  paidAccess: z.boolean(),
  planKey: z.string().min(1),
  intervalMonths: positiveIntSchema,
  monthlyCredits: positiveIntSchema,
  renewalStatus: z.enum(["ok", "confirming", "failed", "cancelled"]),
  periodEnd: z.iso.datetime().optional(),
  graceEndsAt: z.iso.datetime().optional(),
  keptActions: z.array(z.enum(["view", "delete", "revoke"])),
});

const cardUpdateRefusalSchema = z.enum(["unavailable", "no_subscription", "subscription_ended"]);
export type CardUpdateRefusal = z.infer<typeof cardUpdateRefusalSchema>;
const cardUpdateOutputSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("open"), url: httpsUrlSchema }),
  z.strictObject({ status: z.literal("refused"), reason: cardUpdateRefusalSchema }),
]);

const creditsSummarySchema = z.strictObject({
  available: nonNegativeIntSchema,
  usable: z.boolean(),
});

const cancellationRefusalSchema = z.enum(["not_available", "period_ended"]);
export type CancellationRefusal = z.infer<typeof cancellationRefusalSchema>;
const cancellationOutputSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("ok"),
    state: z.enum(["active", "ending"]),
    periodEnd: z.iso.datetime(),
  }),
  z.strictObject({ status: z.literal("refused"), reason: cancellationRefusalSchema }),
]);

const creditSourceSchema = z.enum(["plan", "upgrade", "pack", "correction"]);
const creditEntryKindSchema = z.enum(["grant", "hold", "release", "charge", "expiry", "reversal", "correction"]);
const creditBatchSchema = z.strictObject({
  source: creditSourceSchema,
  credits: nonNegativeIntSchema,
  remaining: nonNegativeIntSchema,
  startsAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  frozen: z.boolean(),
});
const creditHistoryEntrySchema = z.strictObject({
  id: z.uuid(),
  kind: creditEntryKindSchema,
  amount: z.int(),
  at: z.iso.datetime(),
  reason: z.string().optional(),
  batch: z.strictObject({ source: creditSourceSchema, expiresAt: z.iso.datetime() }),
  action: z
    .strictObject({
      key: z.string().min(1),
      estimate: nonNegativeIntSchema,
      charge: nonNegativeIntSchema.optional(),
    })
    .optional(),
});
const creditsInputSchema = z
  .strictObject({ limit: z.int().min(1).max(100).optional(), before: z.uuid().optional() })
  .optional();
const creditsOutputSchema = z.strictObject({
  available: nonNegativeIntSchema,
  held: nonNegativeIntSchema,
  checking: z.array(z.strictObject({ credits: nonNegativeIntSchema, until: z.iso.datetime() })),
  batches: z.array(creditBatchSchema),
  history: z.strictObject({ entries: z.array(creditHistoryEntrySchema), next: z.uuid().optional() }),
  subscription: subscriptionSummarySchema.optional(),
});

const invoiceItemSchema = z.strictObject({
  kind: z.enum(["plan", "pack", "upgrade"]),
  key: z.string().min(1),
  intervalMonths: positiveIntSchema.optional(),
});
const invoiceEntrySchema = z.strictObject({
  id: safeRecordIdSchema,
  date: z.iso.datetime(),
  item: invoiceItemSchema,
  totalCents: nonNegativeIntSchema,
  taxCents: nonNegativeIntSchema.nullable(),
  currency: currencyCodeSchema,
  status: invoiceStatusSchema,
  refundStatus: invoiceRefundStatusSchema.optional(),
  disputeStatus: invoiceDisputeStatusSchema.optional(),
  canDownloadInvoice: z.boolean(),
});
const invoicesInputSchema = z
  .strictObject({ limit: z.int().min(1).max(100).optional(), before: safeRecordIdSchema.optional() })
  .optional();
const invoicesOutputSchema = z.strictObject({
  entries: z.array(invoiceEntrySchema),
  next: safeRecordIdSchema.optional(),
});

const orderStatusInputSchema = z.strictObject({ orderId: z.uuid() });
const orderStatusOutputSchema = z.strictObject({
  orderId: z.uuid(),
  status: z.enum(["pending", "confirmed", "failed"]),
  kind: z.enum(["plan", "pack", "upgrade"]),
  planKey: z.string().min(1).optional(),
  intervalMonths: positiveIntSchema.optional(),
  packKey: z.string().min(1).optional(),
  checkoutUrl: httpsUrlSchema.optional(),
  priceChanged: z.boolean().optional(),
  recordedTerms: z
    .strictObject({ usdCents: positiveIntSchema, taxIncluded: z.boolean(), monthlyCredits: positiveIntSchema })
    .optional(),
  initialSubscription: z.boolean().optional(),
  failureReason: z.enum(["failed", "cancelled", "expired"]).optional(),
});

export const billingContract = {
  overview: oc
    .route({ method: "POST", path: overviewPath, summary: "Read billing overview" })
    .errors(contractErrors)
    .input(z.strictObject({}).optional())
    .output(
      z.strictObject({
        salesOpen: z.boolean(),
        plans: z.array(visiblePlanSchema),
        packs: z.array(visiblePackSchema),
        subscription: subscriptionSummarySchema.optional(),
        pendingChange: pendingRenewalChangeSchema.optional(),
        pendingPayment: orderStatusOutputSchema.optional(),
        credits: creditsSummarySchema.optional(),
      }),
    ),
  credits: oc
    .route({ method: "POST", path: creditsPath, summary: "Read credits, expiry and ledger history" })
    .errors(contractErrors)
    .input(creditsInputSchema)
    .output(creditsOutputSchema),
  invoices: oc
    .route({ method: "POST", path: invoicesPath, summary: "Read payments, refunds and invoice availability" })
    .errors(contractErrors)
    .input(invoicesInputSchema)
    .output(invoicesOutputSchema),
  claimFirstCreation: oc
    .route({
      method: "POST",
      path: `${billingPath}/claimFirstCreation`,
      summary: "Claim the first confirmed subscription's creation entry once",
    })
    .errors(serviceContractErrors)
    .input(orderStatusInputSchema)
    .output(z.strictObject({ claimed: z.boolean() })),
  orderStatus: oc
    .route({
      method: "POST",
      path: `${billingPath}/orderStatus`,
      summary: "Sync and read one checkout order status",
    })
    .errors(serviceContractErrors)
    .input(orderStatusInputSchema)
    .output(orderStatusOutputSchema),
  upgrade: upgradeContract,
  renewalChange: renewalChangeContract,
  checkout: {
    plan: oc
      .route({ method: "POST", path: `${billingPath}/checkout/plan`, summary: "Start checkout for a plan" })
      .errors(serviceContractErrors)
      .input(planCheckoutInputSchema)
      .output(checkoutOutputSchema),
    pack: oc
      .route({
        method: "POST",
        path: `${billingPath}/checkout/pack`,
        summary: "Start checkout for a credit pack",
      })
      .errors(serviceContractErrors)
      .input(packCheckoutInputSchema)
      .output(checkoutOutputSchema),
  },
  card: {
    update: oc
      .route({
        method: "POST",
        path: `${billingPath}/card/update`,
        summary: "Open Dodo page to update the payment card",
      })
      .errors(serviceContractErrors)
      .input(requestKeyInputSchema)
      .output(cardUpdateOutputSchema),
  },
  subscription: {
    cancel: oc
      .route({
        method: "POST",
        path: `${billingPath}/subscription/cancel`,
        summary: "Cancel a plan at period end",
      })
      .errors(serviceContractErrors)
      .input(requestKeyInputSchema)
      .output(cancellationOutputSchema),
    undo: oc
      .route({
        method: "POST",
        path: `${billingPath}/subscription/undo`,
        summary: "Undo a scheduled cancellation",
      })
      .errors(serviceContractErrors)
      .input(requestKeyInputSchema)
      .output(cancellationOutputSchema),
  },
};
