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

const planCheckoutInputSchema = z.strictObject({
  /** The browser makes one key per purchase and repeats it after a failure, so a retry opens the same checkout. */
  requestKey: z.uuid(),
  planKey: z.string().min(1).max(255),
  intervalMonths: z.int().positive(),
});
/** `checkout_closed` means that this request key is used up. The next attempt needs a new one. */
const checkoutRefusalSchema = z.enum(["sales_closed", "not_for_sale", "checkout_closed"]);
export type CheckoutRefusal = z.infer<typeof checkoutRefusalSchema>;
const checkoutOutputSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("open"), url: z.url({ protocol: /^https$/u }) }),
  z.strictObject({ status: z.literal("refused"), reason: checkoutRefusalSchema }),
]);

const subscriptionSummarySchema = z.strictObject({
  state: z.enum(["active", "ending", "grace", "ended"]),
  planKey: z.string().min(1),
  intervalMonths: z.int().positive(),
  monthlyCredits: z.int().positive(),
  renewalStatus: z.enum(["ok", "confirming", "failed", "cancelled"]),
  periodEnd: z.iso.datetime().optional(),
  graceEndsAt: z.iso.datetime().optional(),
  keptActions: z.array(z.enum(["view", "delete", "revoke"])),
});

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
        subscription: subscriptionSummarySchema.optional(),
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
  },
};
