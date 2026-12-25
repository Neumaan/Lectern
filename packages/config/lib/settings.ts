import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";
import productDefaults from "../defaults/product.json" with { type: "json" };
import {
  copyOverridesSchema,
  mergePublicContent,
  navigationOverridesSchema,
  type PublicContent,
} from "./content.ts";
import { featuresOverridesSchema, mergeFeatures, type PublicFeatures } from "./features.ts";
import {
  clerkPublishableKeySchema,
  deploymentUrl,
  offlineClerkPublishableKey,
  resolveProfile,
  type EnvRecord,
  type Profile,
} from "./deployment-settings.ts";
import { localizationOverridesSchema, mergeLocalization, type PublicLocalization } from "./locales.ts";
import { authorshipModeSchema, authorshipThemeSchema, defaultAuthorshipTheme, themeModeSchema } from "./ui.ts";

export const publicBrandingPath = "/public/branding";
export const SETTINGS_SCHEMA_VERSION = 1;
const appNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[^<>]+$/u);
const themeOverridesSchema = z
  .object({
    defaultMode: themeModeSchema.optional(),
    light: authorshipModeSchema.partial().optional(),
    dark: authorshipModeSchema.partial().optional(),
  })
  .strict();

export const portSchema = z.string().regex(/^\d+$/u).transform(Number).pipe(z.number().int().min(1).max(65535));
export const httpUrlSchema = z.url({ protocol: /^https?$/u });
export const httpOriginSchema = httpUrlSchema
  .transform((value) => new URL(value))
  .refine((url) => url.pathname === "/" && !url.username && !url.password && !url.search && !url.hash)
  .transform((url) => url.origin);

export const artifactTypeKeySchema = z.string().regex(/^[a-z][a-z0-9-]*$/u);
export const artifactTypeSchema = z
  .object({
    key: artifactTypeKeySchema,
    label: z.string().min(1),
    available: z.boolean(),
  })
  .strict();

export const publicArtifactTypeSchema = z
  .object({
    key: artifactTypeKeySchema,
    label: z.string().min(1),
  })
  .strict();

export const productSettingsSchema = z
  .object({
    appName: appNameSchema,
    artifactTypes: z.array(artifactTypeSchema).min(1),
    theme: themeOverridesSchema.optional(),
    navigation: navigationOverridesSchema.optional(),
    copy: copyOverridesSchema.optional(),
    features: featuresOverridesSchema.optional(),
    localization: localizationOverridesSchema.optional(),
  })
  .strict()
  .refine(
    (settings) => new Set(settings.artifactTypes.map((item) => item.key)).size === settings.artifactTypes.length,
    "Artifact type keys must be unique.",
  );

export const publishedSettingsEnvelopeSchema = z
  .object({
    schemaVersion: z.literal(SETTINGS_SCHEMA_VERSION),
    settingsVersion: z.number().int().min(0),
    settings: productSettingsSchema,
    publishedAt: z.iso.datetime(),
  })
  .strict();

export const publicSettingsSchema = z
  .object({
    appName: appNameSchema,
    artifactTypes: z.array(publicArtifactTypeSchema),
  })
  .strict();

export const publicThemeSchema = z.object({ theme: authorshipThemeSchema.optional() }).strict();
export const publicBrandingSchema = publicSettingsSchema.pick({ appName: true }).extend(publicThemeSchema.shape);

export type ArtifactType = z.infer<typeof artifactTypeSchema>;
export type PublicArtifactType = z.infer<typeof publicArtifactTypeSchema>;
export type ProductSettings = z.infer<typeof productSettingsSchema>;
export type PublicSettings = z.infer<typeof publicSettingsSchema>;
export type PublishedSettingsEnvelope = z.infer<typeof publishedSettingsEnvelopeSchema>;

export const defaultProductSettings: ProductSettings = productSettingsSchema.parse(productDefaults);

const localOrigins = {
  host: "127.0.0.1",
  apiPort: 3000,
  siteOrigin: "http://127.0.0.1:4321",
  workspaceOrigin: "http://127.0.0.1:5173",
  workspaceUrl: "http://127.0.0.1:5173/app",
  apiOrigin: "http://127.0.0.1:3000",
} as const;

export function projectPublicSettings(settings: ProductSettings): PublicSettings {
  const features = mergeFeatures(settings.features);
  return publicSettingsSchema.parse({
    appName: settings.appName,
    artifactTypes: features.artifactCatalog
      ? settings.artifactTypes.filter((item) => item.available).map(({ key, label }) => ({ key, label }))
      : [],
  });
}

export function projectPublicTheme(settings: ProductSettings) {
  const features = mergeFeatures(settings.features);
  if (!features.themeSync || settings.theme === undefined) return {};
  return publicThemeSchema.parse({
    theme: {
      ...defaultAuthorshipTheme,
      defaultMode: settings.theme.defaultMode ?? defaultAuthorshipTheme.defaultMode,
      light: { ...defaultAuthorshipTheme.light, ...settings.theme.light },
      dark: { ...defaultAuthorshipTheme.dark, ...settings.theme.dark },
    },
  });
}

export function projectPublicContent(settings: ProductSettings): PublicContent {
  return mergePublicContent({ navigation: settings.navigation, copy: settings.copy });
}

export function projectPublicFeatures(settings: ProductSettings): PublicFeatures {
  return mergeFeatures(settings.features);
}

export function projectPublicLocalization(settings: ProductSettings): PublicLocalization {
  return mergeLocalization(settings.localization);
}

function parseSetting<T>(schema: z.ZodType<T>, raw: unknown, message: string): T {
  const result = schema.safeParse(raw);
  if (!result.success) throw new Error(message);
  return result.data;
}

function validateWithEnvCore<T>(name: string, schema: z.ZodType<T>, raw: string | undefined, message: string): T {
  const validated = createEnv({
    server: { value: z.string() },
    runtimeEnv: { value: raw },
    isServer: true,
    emptyStringAsUndefined: false,
    onValidationError: () => {
      throw new Error(message);
    },
  });
  return parseSetting(schema, validated.value, `Invalid ${name}. ${message.replace(/^Invalid [^.]+\. /u, "")}`);
}

function parseProfileSetting<T>(options: {
  name: string;
  raw: string | undefined;
  localFallback: string;
  profile: Profile;
  schema: z.ZodType<T>;
  invalidDetail: string;
}): T {
  const value = options.raw ?? (options.profile === "local" ? options.localFallback : undefined);
  const message =
    value === undefined
      ? `Invalid ${options.name}. Required in production profile.`
      : `Invalid ${options.name}. ${options.invalidDetail}`;
  return validateWithEnvCore(options.name, options.schema, value, message);
}

export function parseProductSettingsEnv(env: EnvRecord, profile: Profile = resolveProfile(env)): ProductSettings {
  const raw = env["PRODUCT_SETTINGS_JSON"];
  if (raw === undefined) {
    if (profile === "local") return defaultProductSettings;
    throw new Error("Invalid PRODUCT_SETTINGS_JSON. Required in production profile.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Invalid PRODUCT_SETTINGS_JSON. Supply valid JSON.");
  }
  return parseSetting(
    productSettingsSchema,
    parsed,
    "Invalid PRODUCT_SETTINGS_JSON. Supply a non-empty appName and unique artifactTypes.",
  );
}

export type ApiEnv = {
  profile: Profile;
  host: string;
  port: number;
  workspaceOrigin: string;
  productSettings: ProductSettings;
};

export function parseApiEnv(env: EnvRecord): ApiEnv {
  const profile = resolveProfile(env);
  const port = parseProfileSetting({
    name: "PORT",
    raw: env["PORT"],
    localFallback: String(localOrigins.apiPort),
    profile,
    schema: portSchema,
    invalidDetail: "Supply a decimal port from 1 to 65535.",
  });
  const rawHost = env["HOST"] ?? (profile === "local" ? localOrigins.host : "0.0.0.0");
  const host = parseSetting(z.string().min(1), rawHost, "Invalid HOST. Supply a non-empty host.");
  const workspaceOrigin = parseProfileSetting({
    name: "WORKSPACE_ORIGIN",
    raw: env["WORKSPACE_ORIGIN"],
    localFallback: localOrigins.workspaceOrigin,
    profile,
    schema: deploymentUrl(env, httpOriginSchema),
    invalidDetail: "Must be an HTTP or HTTPS origin.",
  });
  return { profile, host, port, workspaceOrigin, productSettings: parseProductSettingsEnv(env, profile) };
}

export type SiteEnv = {
  profile: Profile;
  siteOrigin: string;
  workspaceUrl: string;
  productSettings: ProductSettings;
};

export function parseSiteEnv(env: EnvRecord): SiteEnv {
  const profile = resolveProfile(env);
  const siteOrigin = parseProfileSetting({
    name: "PUBLIC_SITE_ORIGIN",
    raw: env["PUBLIC_SITE_ORIGIN"],
    localFallback: localOrigins.siteOrigin,
    profile,
    schema: deploymentUrl(env, httpUrlSchema),
    invalidDetail: "Must be an HTTP or HTTPS URL.",
  });
  const workspaceUrl = parseProfileSetting({
    name: "PUBLIC_WORKSPACE_URL",
    raw: env["PUBLIC_WORKSPACE_URL"],
    localFallback: localOrigins.workspaceUrl,
    profile,
    schema: deploymentUrl(env, httpUrlSchema),
    invalidDetail: "Must be an HTTP or HTTPS URL.",
  });
  return { profile, siteOrigin, workspaceUrl, productSettings: parseProductSettingsEnv(env, profile) };
}

export type WebEnv = {
  profile: Profile;
  publicSiteOrigin: string;
  apiOrigin: string;
  clerkPublishableKey: string;
};

export function parseWebEnv(env: EnvRecord): WebEnv {
  const profile = resolveProfile(env);
  const publicSiteOrigin = parseProfileSetting({
    name: "VITE_PUBLIC_SITE_ORIGIN",
    raw: env["VITE_PUBLIC_SITE_ORIGIN"],
    localFallback: localOrigins.siteOrigin,
    profile,
    schema: deploymentUrl(env, httpOriginSchema),
    invalidDetail: "Must be an HTTP or HTTPS origin.",
  });
  const apiOrigin = parseProfileSetting({
    name: "VITE_API_ORIGIN",
    raw: env["VITE_API_ORIGIN"],
    localFallback: localOrigins.apiOrigin,
    profile,
    schema: deploymentUrl(env, httpOriginSchema),
    invalidDetail: "Must be an HTTP or HTTPS origin.",
  });
  const clerkPublishableKey = parseProfileSetting({
    name: "VITE_CLERK_PUBLISHABLE_KEY",
    raw: env["VITE_CLERK_PUBLISHABLE_KEY"],
    localFallback: offlineClerkPublishableKey,
    profile,
    schema: clerkPublishableKeySchema(env),
    invalidDetail: "Supply the publishable key of the environment's Clerk instance.",
  });
  return { profile, publicSiteOrigin, apiOrigin, clerkPublishableKey };
}
