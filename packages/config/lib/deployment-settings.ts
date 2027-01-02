import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";
import { localStack } from "@acme/local-stack";
import { decodeClerkPublishableKey } from "./clerk-key.ts";
import type { EnvRecord } from "./policies.ts";
import { defaultProductSettings, productSettingsSchema, type ProductSettings } from "./settings.ts";
import { localOrigins } from "./site.ts";

export type { EnvRecord } from "./policies.ts";
export const profileSchema = z.enum(["production", "local"]);
export type Profile = z.infer<typeof profileSchema>;

const deploymentEnvironmentSchema = z.enum(["local", "ci", "staging", "production"]);
export const invalidEnvironmentMessage = "Invalid APP_ENVIRONMENT. Supply local, ci, staging or production.";
export type DeploymentEnvironment = z.infer<typeof deploymentEnvironmentSchema>;

export function resolveProfile(env: EnvRecord): Profile {
  const environment = deploymentEnvironmentSchema.optional().safeParse(env["APP_ENVIRONMENT"]);
  if (!environment.success) throw new Error(invalidEnvironmentMessage);

  const requested = env["APP_PROFILE"];
  if (environment.data === undefined) {
    const profile = profileSchema.safeParse(requested ?? "production");
    if (!profile.success) throw new Error("Invalid APP_PROFILE. Supply local or production.");
    return profile.data;
  }

  const profile = environment.data === "local" ? "local" : "production";
  if (requested !== undefined && requested !== profile)
    throw new Error("Invalid APP_PROFILE for APP_ENVIRONMENT.");
  return profile;
}

/** `APP_ENVIRONMENT`, or the environment its profile implies when it is unset. */
export function resolveEnvironment(env: EnvRecord): DeploymentEnvironment {
  const profile = resolveProfile(env);
  const environment = deploymentEnvironmentSchema.optional().parse(env["APP_ENVIRONMENT"]);
  return environment ?? (profile === "local" ? "local" : "production");
}

/** Staging and production. Hosted environments require HTTPS URLs and refuse the offline fixtures. */
export function isHosted(env: EnvRecord) {
  return env["APP_ENVIRONMENT"] === "staging" || env["APP_ENVIRONMENT"] === "production";
}

function deploymentUrl<T extends string>(env: EnvRecord, schema: z.ZodType<T>): z.ZodType<T> {
  return isHosted(env) ? schema.refine((url) => url.startsWith("https://")) : schema;
}

/** Points the browser at the offline Clerk Frontend API fixture. Hosted builds reject it. */
const offlineClerkPublishableKey = `pk_test_${btoa("clerk.lectern.test$")}`;

function clerkPublishableKeySchema(env: EnvRecord) {
  return z
    .string()
    .regex(/^pk_(?:test|live)_[A-Za-z0-9+/]+={0,2}$/u)
    .refine((key) => decodeClerkPublishableKey(key) !== undefined)
    .refine((key) => !isHosted(env) || key !== offlineClerkPublishableKey);
}

export const portSchema = z.string().regex(/^\d+$/u).transform(Number).pipe(z.number().int().min(1).max(65535));
export const httpUrlSchema = z.url({ protocol: /^https?$/u });
export const httpOriginSchema = httpUrlSchema
  .transform((value) => new URL(value))
  .refine((url) => url.pathname === "/" && !url.username && !url.password && !url.search && !url.hash)
  .transform((url) => url.origin);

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
    localFallback: String(localStack.ports.api),
    profile,
    schema: portSchema,
    invalidDetail: "Supply a decimal port from 1 to 65535.",
  });
  const rawHost = env["HOST"] ?? (profile === "local" ? localStack.host : "0.0.0.0");
  const host = parseSetting(z.string().min(1), rawHost, "Invalid HOST. Supply a non-empty host.");
  const workspaceOrigin = parseProfileSetting({
    name: "WORKSPACE_ORIGIN",
    raw: env["WORKSPACE_ORIGIN"],
    localFallback: localOrigins.workspace,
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
    localFallback: localOrigins.site,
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
    localFallback: localOrigins.site,
    profile,
    schema: deploymentUrl(env, httpOriginSchema),
    invalidDetail: "Must be an HTTP or HTTPS origin.",
  });
  const apiOrigin = parseProfileSetting({
    name: "VITE_API_ORIGIN",
    raw: env["VITE_API_ORIGIN"],
    localFallback: localOrigins.api,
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

/** The workspace Worker's runtime variables. The Worker reads the API origin from a binding, not a build define. */
export function parseWorkspaceWorkerEnv(env: EnvRecord) {
  const profile = resolveProfile(env);
  const apiOrigin = parseProfileSetting({
    name: "API_ORIGIN",
    raw: env["API_ORIGIN"],
    localFallback: localOrigins.api,
    profile,
    schema: deploymentUrl(env, httpOriginSchema),
    invalidDetail: "Must be an HTTP origin, and HTTPS in staging and production.",
  });
  const publicSiteOrigin = parseProfileSetting({
    name: "PUBLIC_SITE_ORIGIN",
    raw: env["PUBLIC_SITE_ORIGIN"],
    localFallback: localOrigins.site,
    profile,
    schema: deploymentUrl(env, httpOriginSchema),
    invalidDetail: "Must be an HTTP origin, and HTTPS in staging and production.",
  });
  return { profile, apiOrigin, publicSiteOrigin };
}
