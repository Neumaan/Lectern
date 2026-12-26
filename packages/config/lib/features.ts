import { z } from "zod";
import featureDefaults from "../defaults/features.json" with { type: "json" };

export const publicFeaturesPath = "/public/features";

const featureFlagsSchema = z
  .object({
    helpPage: z.boolean(),
    publicSiteLink: z.boolean(),
    artifactCatalog: z.boolean(),
    themeSync: z.boolean(),
    emailCodeSignIn: z.boolean(),
    googleSignIn: z.boolean(),
  })
  .strict();

/** Operators sign in through the same page, so turning off every method would lock them out. */
export const publicFeaturesSchema = featureFlagsSchema.refine(
  (features) => features.emailCodeSignIn || features.googleSignIn,
  "At least one sign-in method must stay enabled.",
);

export const featuresOverridesSchema = featureFlagsSchema.partial();

export type PublicFeatures = z.infer<typeof publicFeaturesSchema>;
export type FeaturesOverrides = z.infer<typeof featuresOverridesSchema>;

export const defaultFeatures: PublicFeatures = publicFeaturesSchema.parse(featureDefaults);

export function mergeFeatures(overrides?: {
  [K in keyof PublicFeatures]?: PublicFeatures[K] | undefined;
}): PublicFeatures {
  if (!overrides) return defaultFeatures;
  const merged = publicFeaturesSchema.safeParse({ ...defaultFeatures, ...overrides });
  if (!merged.success) throw new Error(merged.error.issues.map((issue) => issue.message).join(" "));
  return merged.data;
}
