import { oc } from "@orpc/contract";
import { z } from "zod";
import { serviceContractErrors } from "./config-contract.ts";
import { privateRpcPrefix } from "./private-rpc-paths.ts";

export const billingPath = `${privateRpcPrefix}/billing` as const;

export const planKeySchema = z.string().min(1).max(255);
export const positiveIntSchema = z.int().positive();
export const nonNegativeIntSchema = z.int().nonnegative();
export const httpsUrlSchema = z.url({ protocol: /^https$/u });
export const requestKeyInputSchema = z.strictObject({ requestKey: z.uuid() });

const planChoiceFields = { planKey: planKeySchema, intervalMonths: positiveIntSchema };
const planChoiceInputSchema = z.strictObject(planChoiceFields);
export const requestPlanChoiceInputSchema = z.strictObject({ requestKey: z.uuid(), ...planChoiceFields });

const upgradeRefusalSchema = z.enum([
  "sales_closed",
  "not_available",
  "no_subscription",
  "ended",
  "in_grace",
  "cancellation_set",
  "not_upgrade",
  "payment_failed",
]);
const upgradeRefusedOutputSchema = z.strictObject({
  status: z.literal("refused"),
  reason: upgradeRefusalSchema,
});
const upgradeActionRequiredOutputSchema = z.strictObject({
  status: z.literal("action_required"),
  url: httpsUrlSchema,
});
const upgradePreviewBaseFields = {
  chargeCents: nonNegativeIntSchema,
  taxCents: nonNegativeIntSchema,
  totalCents: nonNegativeIntSchema,
  currency: z.literal("USD"),
  taxIncluded: z.boolean(),
  keptCredits: nonNegativeIntSchema,
  totalCreditsAfter: nonNegativeIntSchema,
};

export const pendingRenewalChangeSchema = z.strictObject({
  kind: z.enum(["renewal", "price_change"]),
  planKey: z.string().min(1),
  intervalMonths: positiveIntSchema,
  usdCents: positiveIntSchema,
  taxIncluded: z.boolean(),
  monthlyCredits: positiveIntSchema,
  effectiveAt: z.iso.datetime(),
  status: z.enum(["pending", "failed"]),
  droppedOnFailure: z.boolean(),
});

const renewalChangeRefusalSchema = z.enum([
  "unavailable",
  "not_available",
  "no_subscription",
  "ended",
  "in_grace",
  "cancellation_set",
  "same_plan",
  "not_renewal_change",
]);

export const upgradeContract = {
  preview: oc
    .route({ method: "POST", path: `${billingPath}/upgrade/preview`, summary: "Preview a monthly plan upgrade" })
    .errors(serviceContractErrors)
    .input(planChoiceInputSchema)
    .output(
      z.discriminatedUnion("status", [
        z.strictObject({
          status: z.literal("ok"),
          ...upgradePreviewBaseFields,
          addedCredits: positiveIntSchema,
          newRenewalDate: z.iso.datetime(),
        }),
        upgradeRefusedOutputSchema,
      ]),
    ),
  start: oc
    .route({ method: "POST", path: `${billingPath}/upgrade/start`, summary: "Start a monthly plan upgrade" })
    .errors(serviceContractErrors)
    .input(requestPlanChoiceInputSchema)
    .output(
      z.discriminatedUnion("status", [
        z.strictObject({
          status: z.literal("ok"),
          newRenewalDate: z.iso.datetime(),
          addedCredits: positiveIntSchema,
          totalCreditsAfter: nonNegativeIntSchema,
        }),
        upgradeActionRequiredOutputSchema,
        upgradeRefusedOutputSchema,
      ]),
    ),
  previewAnnual: oc
    .route({
      method: "POST",
      path: `${billingPath}/upgrade/previewAnnual`,
      summary: "Preview an annual plan upgrade",
    })
    .errors(serviceContractErrors)
    .input(planChoiceInputSchema)
    .output(
      z.discriminatedUnion("status", [
        z.strictObject({
          status: z.literal("ok"),
          ...upgradePreviewBaseFields,
          addedCredits: nonNegativeIntSchema,
          nextMonthCredits: positiveIntSchema,
          renewalDate: z.iso.datetime(),
        }),
        z.strictObject({
          status: z.literal("below_minimum"),
          offerAtRenewal: z.literal(true),
          renewalDate: z.iso.datetime(),
          keptCredits: nonNegativeIntSchema,
          nextMonthCredits: positiveIntSchema,
        }),
        upgradeRefusedOutputSchema,
      ]),
    ),
  startAnnual: oc
    .route({
      method: "POST",
      path: `${billingPath}/upgrade/startAnnual`,
      summary: "Start an annual plan upgrade",
    })
    .errors(serviceContractErrors)
    .input(requestPlanChoiceInputSchema)
    .output(
      z.discriminatedUnion("status", [
        z.strictObject({
          status: z.literal("ok"),
          renewalDate: z.iso.datetime(),
          addedCredits: nonNegativeIntSchema,
          totalCreditsAfter: nonNegativeIntSchema,
          nextMonthCredits: positiveIntSchema,
        }),
        upgradeActionRequiredOutputSchema,
        upgradeRefusedOutputSchema,
      ]),
    ),
};

export const renewalChangeContract = {
  schedule: oc
    .route({
      method: "POST",
      path: `${billingPath}/renewalChange/schedule`,
      summary: "Schedule a downgrade or shorter interval for the next renewal",
    })
    .errors(serviceContractErrors)
    .input(requestPlanChoiceInputSchema)
    .output(
      z.discriminatedUnion("status", [
        z.strictObject({ status: z.literal("ok"), pending: pendingRenewalChangeSchema }),
        z.strictObject({ status: z.literal("refused"), reason: renewalChangeRefusalSchema }),
      ]),
    ),
  remove: oc
    .route({
      method: "POST",
      path: `${billingPath}/renewalChange/remove`,
      summary: "Remove a pending renewal plan change",
    })
    .errors(serviceContractErrors)
    .input(requestKeyInputSchema)
    .output(
      z.discriminatedUnion("status", [
        z.strictObject({ status: z.literal("ok"), removed: z.boolean() }),
        z.strictObject({ status: z.literal("refused"), reason: z.literal("unavailable") }),
      ]),
    ),
};
