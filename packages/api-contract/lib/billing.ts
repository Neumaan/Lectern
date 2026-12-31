import { oc } from "@orpc/contract";
import { z } from "zod";
import { serviceContractErrors } from "./config-contract.ts";
import { contractErrors } from "./errors.ts";
import { privateRpcPrefix } from "./private-rpc-paths.ts";

const billingPath = `${privateRpcPrefix}/billing` as const;
const overviewPath = `${billingPath}/overview` as const;
const creditsPath = `${billingPath}/credits` as const;

/** Billing procedures that change nothing. Any other billing path counts as an account write. */
export const billingReadPaths: readonly string[] = [overviewPath, creditsPath];
export const defaultHistoryPageSize = 25;

// Strict, so a product ID, provider cost or margin added upstream fails here instead of reaching a browser.
const planPriceSchema = z.strictObject({
  intervalMonths: z.int().positive(),
  usdCents: z.int().positive(),
  taxIncluded: z.boolean(),
  forSale: z.boolean(),
});
const visiblePlanSchema = z.strictObject({
  key: z.string().min(1),
  label: z.string().min(1),
  monthlyCredits: z.int().positive(),
  prices: z.array(planPriceSchema).min(1),
});
const visiblePackSchema = z.strictObject({
  key: z.string().min(1),
  label: z.string().min(1),
  credits: z.int().positive(),
  usdCents: z.int().positive(),
  taxIncluded: z.boolean(),
  validDays: z.int().positive(),
  forSale: z.boolean(),
});

const planCheckoutInputSchema = z.strictObject({
  /** The browser makes one key per purchase and repeats it after a failure, so a retry opens the same checkout. */
  requestKey: z.uuid(),
  planKey: z.string().min(1).max(255),
  intervalMonths: z.int().positive(),
});
const packCheckoutInputSchema = z.strictObject({
  requestKey: z.uuid(),
  packKey: z.string().min(1).max(255),
});
/** `checkout_closed` means that this request key is used up. The next attempt needs a new one. */
const checkoutRefusalSchema = z.enum(["sales_closed", "not_for_sale", "checkout_closed", "paid_access_required"]);
export type CheckoutRefusal = z.infer<typeof checkoutRefusalSchema>;
const checkoutOutputSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("open"), url: z.url({ protocol: /^https$/u }) }),
  z.strictObject({ status: z.literal("refused"), reason: checkoutRefusalSchema }),
]);

const subscriptionSummarySchema = z.strictObject({
  state: z.enum(["active", "ending", "grace", "ended"]),
  paidAccess: z.boolean(),
  planKey: z.string().min(1),
  intervalMonths: z.int().positive(),
  monthlyCredits: z.int().positive(),
  renewalStatus: z.enum(["ok", "confirming", "failed", "cancelled"]),
  periodEnd: z.iso.datetime().optional(),
  graceEndsAt: z.iso.datetime().optional(),
  keptActions: z.array(z.enum(["view", "delete", "revoke"])),
});

const cardUpdateInputSchema = z.strictObject({
  requestKey: z.uuid(),
});
const cardUpdateRefusalSchema = z.enum(["unavailable", "no_subscription", "subscription_ended"]);
export type CardUpdateRefusal = z.infer<typeof cardUpdateRefusalSchema>;
const cardUpdateOutputSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("open"), url: z.url({ protocol: /^https$/u }) }),
  z.strictObject({ status: z.literal("refused"), reason: cardUpdateRefusalSchema }),
]);

const creditsSummarySchema = z.strictObject({
  available: z.int().nonnegative(),
  usable: z.boolean(),
});

const cancellationInputSchema = z.strictObject({
  /** Generated per cancel or undo attempt and reused on retry until settled. */
  requestKey: z.uuid(),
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
  credits: z.int().nonnegative(),
  remaining: z.int().nonnegative(),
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
      estimate: z.int().nonnegative(),
      charge: z.int().nonnegative().optional(),
    })
    .optional(),
});
const creditsInputSchema = z
  .strictObject({
    limit: z.int().min(1).max(100).optional(),
    before: z.uuid().optional(),
  })
  .optional();
const creditsOutputSchema = z.strictObject({
  available: z.int().nonnegative(),
  held: z.int().nonnegative(),
  checking: z.array(z.strictObject({ credits: z.int().nonnegative(), until: z.iso.datetime() })),
  batches: z.array(creditBatchSchema),
  history: z.strictObject({
    entries: z.array(creditHistoryEntrySchema),
    next: z.uuid().optional(),
  }),
  subscription: subscriptionSummarySchema.optional(),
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
        credits: creditsSummarySchema.optional(),
      }),
    ),
  credits: oc
    .route({ method: "POST", path: creditsPath, summary: "Read credits, expiry and ledger history" })
    .errors(contractErrors)
    .input(creditsInputSchema)
    .output(creditsOutputSchema),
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
      .input(cardUpdateInputSchema)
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
      .input(cancellationInputSchema)
      .output(cancellationOutputSchema),
    undo: oc
      .route({
        method: "POST",
        path: `${billingPath}/subscription/undo`,
        summary: "Undo a scheduled cancellation",
      })
      .errors(serviceContractErrors)
      .input(cancellationInputSchema)
      .output(cancellationOutputSchema),
  },
};
