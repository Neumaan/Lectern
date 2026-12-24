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

export function deploymentUrl<T extends string>(env: EnvRecord, schema: z.ZodType<T>): z.ZodType<T> {
  const environment = env["APP_ENVIRONMENT"];
  return environment === "staging" || environment === "production"
    ? schema.refine((url) => url.startsWith("https://"))
    : schema;
}
