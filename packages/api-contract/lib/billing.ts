import { oc } from "@orpc/contract";
import { z } from "zod";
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
});
const visiblePlanSchema = z.strictObject({
  key: z.string().min(1),
  label: z.string().min(1),
  monthlyCredits: z.int().positive(),
  prices: z.array(planPriceSchema).min(1),
});

export const billingContract = {
  overview: oc
    .route({ method: "POST", path: overviewPath, summary: "Read billing overview" })
    .errors(contractErrors)
    .input(z.strictObject({}).optional())
    .output(z.strictObject({ plans: z.array(visiblePlanSchema) })),
};
