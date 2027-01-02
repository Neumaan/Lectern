import { z } from "zod";

const key = z
  .string()
  .max(64)
  .regex(/^[a-z][a-z0-9-]*$/u);
export const onboardingChoiceSchema = z.object({
  plan: key.optional(),
  interval: z.enum(["monthly", "annual"]).optional(),
  template: key.optional(),
  example: key.optional(),
});
export const rememberedPriceSchema = z.strictObject({
  usdCents: z.int().positive(),
  taxIncluded: z.boolean(),
  monthlyCredits: z.int().positive(),
});
export const rememberedChoicesSchema = z.strictObject({
  choices: onboardingChoiceSchema,
  unavailable: z.array(z.enum(["plan", "interval", "template", "example"])),
  expired: z.boolean(),
  originalPrice: rememberedPriceSchema.optional(),
  currentPrice: rememberedPriceSchema.optional(),
});
export type RememberedChoices = z.infer<typeof rememberedChoicesSchema>;
