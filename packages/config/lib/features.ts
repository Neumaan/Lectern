import { z } from "zod";
import featureDefaults from "../defaults/features.json" with { type: "json" };

export const publicFeaturesPath = "/public/features";

export const publicFeaturesSchema = z
  .object({
    helpPage: z.boolean(),
    publicSiteLink: z.boolean(),
    artifactCatalog: z.boolean(),
    themeSync: z.boolean(),
  })
  .strict();

export const featuresOverridesSchema = publicFeaturesSchema.partial();

export type PublicFeatures = z.infer<typeof publicFeaturesSchema>;
export type FeaturesOverrides = z.infer<typeof featuresOverridesSchema>;

export const defaultFeatures: PublicFeatures = publicFeaturesSchema.parse(featureDefaults);

export function mergeFeatures(overrides?: {
  [K in keyof PublicFeatures]?: PublicFeatures[K] | undefined;
}): PublicFeatures {
  if (!overrides) return defaultFeatures;
  return publicFeaturesSchema.parse({ ...defaultFeatures, ...overrides });
}
