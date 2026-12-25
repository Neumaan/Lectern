import { z } from "zod";

export type EnvRecord = Readonly<Record<string, string | undefined>>;
export const profileSchema = z.enum(["production", "local"]);
export type Profile = z.infer<typeof profileSchema>;

const deploymentEnvironmentSchema = z.enum(["local", "ci", "staging", "production"]);

export function resolveProfile(env: EnvRecord): Profile {
  const environment = deploymentEnvironmentSchema.optional().safeParse(env["APP_ENVIRONMENT"]);
  if (!environment.success) throw new Error("Invalid APP_ENVIRONMENT. Supply local, ci, staging or production.");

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

function hosted(env: EnvRecord) {
  return env["APP_ENVIRONMENT"] === "staging" || env["APP_ENVIRONMENT"] === "production";
}

export function deploymentUrl<T extends string>(env: EnvRecord, schema: z.ZodType<T>): z.ZodType<T> {
  return hosted(env) ? schema.refine((url) => url.startsWith("https://")) : schema;
}

/** Points the browser at the offline Clerk Frontend API fixture. Hosted builds reject it. */
export const offlineClerkPublishableKey = `pk_test_${btoa("clerk.lectern.test$")}`;

function publishesFrontendApi(key: string) {
  try {
    return atob(key.slice("pk_test_".length)).endsWith("$");
  } catch {
    return false;
  }
}

export function clerkPublishableKeySchema(env: EnvRecord) {
  return z
    .string()
    .regex(/^pk_(?:test|live)_[A-Za-z0-9+/]+={0,2}$/u)
    .refine(publishesFrontendApi)
    .refine((key) => !hosted(env) || key !== offlineClerkPublishableKey);
}
