import { z } from "zod";
import { keptActionSchema } from "./policies.ts";
import { safeTextSchema, templateTextSchema, copyTokenPattern } from "./content-copy.ts";
import defaults from "../defaults/plans.json" with { type: "json" };

const positive = z.int().positive();
const text = z.string().trim().min(1);
const offer = { key: text, label: safeTextSchema(120), visible: z.boolean(), order: z.int().nonnegative() };
const priceMetadata = { dodoProductId: text.optional(), taxIncluded: z.boolean() };
const intervalPrice = z.strictObject({ ...priceMetadata, intervalMonths: positive, usdCents: z.int().min(100) });
const unique = (values: readonly unknown[]) => new Set(values).size === values.length;
const prices = z
  .array(intervalPrice)
  .min(1)
  .refine((items) => unique(items.map((item) => item.intervalMonths)), "Duplicate billing interval.")
  .refine((items) => {
    const monthly = items.find((item) => item.intervalMonths === 1);
    const annual = items.find((item) => item.intervalMonths === 12);
    return !monthly || !annual || annual.usdCents < 12 * monthly.usdCents;
  }, "Annual price must be below twelve monthly payments.");
const plan = z.strictObject({ ...offer, monthlyCredits: positive, prices });
const pack = z.strictObject({
  ...offer,
  ...priceMetadata,
  credits: positive,
  validDays: positive,
  usdCents: z.int().min(50),
});
const percent = z.int().min(0).max(100);
function notice(...tokens: string[]) {
  const template = (max: number) =>
    templateTextSchema(max, [], tokens).refine((value) => !/[{}]/u.test(value.replace(copyTokenPattern, "")));
  return z.strictObject({
    enabled: z.boolean(),
    subject: template(160).regex(/^[^\r\n]+$/u),
    body: template(4000),
  });
}

export const billingCatalogSchema = z
  .strictObject({
    plans: z.array(plan),
    packs: z.array(pack),
    providerCostMicrosPerCredit: positive,
    minimumChargeCredits: positive,
    estimateMarginPercent: percent,
    unknownCostHoldHours: positive,
    graceDays: z.int().nonnegative(),
    lowCreditPercent: percent,
    packReminderDays: z.array(positive).refine(unique),
    newSalesAllowed: z.boolean(),
    dailyRunUtc: z.iso.time({ precision: -1 }),
    keptActions: z.array(keptActionSchema).refine(unique),
    notices: z.strictObject({
      lowCredits: notice("credits"),
      packExpiring: notice("credits", "expiryDate"),
      termsChanging: notice("renewalDate", "price", "monthlyCredits"),
      accessEnded: notice(),
    }),
  })
  .refine(
    ({ plans, packs }) => unique([...plans, ...packs].map((item) => item.key)),
    "Plan and pack keys must be unique.",
  );

type BillingCatalog = z.infer<typeof billingCatalogSchema>;

type CatalogSettings = { billing?: BillingCatalog | undefined };
export function billingCatalogFor(settings: CatalogSettings = {}): BillingCatalog {
  return billingCatalogSchema.parse(settings.billing ?? defaults, { jitless: true });
}

export function retainsBillingKeys(active: CatalogSettings = {}, candidate: CatalogSettings): boolean {
  const current = billingCatalogFor(active);
  const next = billingCatalogFor(candidate);
  return (["plans", "packs"] as const).every((kind) => {
    const keys = new Set(next[kind].map((item) => item.key));
    return current[kind].every((item) => keys.has(item.key));
  });
}
