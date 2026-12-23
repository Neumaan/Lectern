import { z } from "zod";
import contentDefaults from "../defaults/content.json" with { type: "json" };

export const publicContentPath = "/public/content";

const safeTextSchema = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^<>]+$/u);

export const publicNavigationSchema = z
  .object({
    siteNavLabel: safeTextSchema(80),
    homeLabel: safeTextSchema(60),
    helpLabel: safeTextSchema(60),
    getHelpLabel: safeTextSchema(60),
    openWorkspaceLabel: safeTextSchema(60),
    publicSiteLabel: safeTextSchema(60),
    skipToContentLabel: safeTextSchema(60),
  })
  .strict();

export const publicCopySchema = z
  .object({
    homeTitle: safeTextSchema(80),
    homeDescription: safeTextSchema(240),
    homeLead: safeTextSchema(300),
    helpTitle: safeTextSchema(80),
    helpDescription: safeTextSchema(240),
    helpOpenHeading: safeTextSchema(120),
    helpOpenBody: safeTextSchema(400),
    helpRecoveryHeading: safeTextSchema(120),
    helpRecoveryBody: safeTextSchema(400),
    workspaceHeading: safeTextSchema(80),
    availableArtifactsHeading: safeTextSchema(120),
    emptyArtifactsMessage: safeTextSchema(240),
    workspaceHelpNote: safeTextSchema(240),
    unavailableHeading: safeTextSchema(120),
    unavailableBody: safeTextSchema(240),
    reloadLabel: safeTextSchema(60),
    notFoundHeading: safeTextSchema(120),
    notFoundBody: safeTextSchema(240),
    notFoundSiteMessage: safeTextSchema(240),
    backToWorkspaceLabel: safeTextSchema(60),
    retryLabel: safeTextSchema(60),
    referenceLabel: safeTextSchema(60),
    settingsErrorMessage: safeTextSchema(240),
    settingsFallbackMessage: safeTextSchema(240),
  })
  .strict();

export const publicContentSchema = z
  .object({
    navigation: publicNavigationSchema,
    copy: publicCopySchema,
  })
  .strict();

export const navigationOverridesSchema = publicNavigationSchema.partial();
export const copyOverridesSchema = publicCopySchema.partial();

export type PublicNavigation = z.infer<typeof publicNavigationSchema>;
export type PublicCopy = z.infer<typeof publicCopySchema>;
export type PublicContent = z.infer<typeof publicContentSchema>;

export const defaultPublicContent: PublicContent = publicContentSchema.parse(contentDefaults);

export function mergePublicContent(overrides?: {
  navigation?: { [K in keyof PublicNavigation]?: PublicNavigation[K] | undefined } | undefined;
  copy?: { [K in keyof PublicCopy]?: PublicCopy[K] | undefined } | undefined;
}): PublicContent {
  if (!overrides) return defaultPublicContent;
  return publicContentSchema.parse({
    navigation: { ...defaultPublicContent.navigation, ...overrides.navigation },
    copy: { ...defaultPublicContent.copy, ...overrides.copy },
  });
}
