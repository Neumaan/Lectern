import { oc } from "@orpc/contract";
import { z } from "zod";
import { serviceContractErrors } from "./config-contract.ts";
import { contractErrors } from "./errors.ts";
import { privateRpcPrefix } from "./private-rpc-paths.ts";

const billingPath = `${privateRpcPrefix}/billing` as const;
const overviewPath = `${billingPath}/overview` as const;

/** Billing procedures that change nothing. Any other billing path counts as an account write. */
export const billingReadPaths: readonly string[] = [overviewPath];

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

const cardUpdateInputSchema = z.strictObject({
  requestKey: z.uuid(),
});
const cardUpdateRefusalSchema = z.enum(["unavailable", "no_subscription", "subscription_ended"]);
export type CardUpdateRefusal = z.infer<typeof cardUpdateRefusalSchema>;
const cardUpdateOutputSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("open"), url: z.url({ protocol: /^https$/u }) }),
  z.strictObject({ status: z.literal("refused"), reason: cardUpdateRefusalSchema }),
]);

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
  checkout: {
    plan: oc
      .route({ method: "POST", path: `${billingPath}/checkout/plan`, summary: "Start checkout for a plan" })
      .errors(serviceContractErrors)
      .input(planCheckoutInputSchema)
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
};
