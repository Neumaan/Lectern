import { parseAppDatabaseEnv, type AppDatabaseSettings } from "@acme/db";
import { httpOriginSchema, parseApiEnv, type ApiEnv } from "@acme/config";
import { z } from "zod";
import { isAbsolute } from "node:path";

function isHosted(env: NodeJS.ProcessEnv): boolean {
  return env["APP_ENVIRONMENT"] === "staging" || env["APP_ENVIRONMENT"] === "production";
}

function readEnv<T>(schema: z.ZodType<T>, env: NodeJS.ProcessEnv): T {
  const result = schema.safeParse(env);
  if (!result.success) {
    throw new Error(
      `Invalid configuration. Fields: ${result.error.issues.map((issue) => issue.path.join(".")).join(", ")}`,
    );
  }
  return result.data;
}

export function loadPublicSettingsEnv(env: NodeJS.ProcessEnv) {
  const hosted = isHosted(env);
  return readEnv(
    z.object({
      PUBLIC_SETTINGS_COPY_FILE: z
        .string()
        .refine((path) => !hosted && isAbsolute(path))
        .optional(),
      PUBLIC_SITE_ORIGIN: httpOriginSchema.refine((origin) => !hosted || origin.startsWith("https://")).optional(),
    }),
    env,
  );
}

export function loadApiEnv(env: NodeJS.ProcessEnv = process.env): {
  api: ApiEnv;
  database: AppDatabaseSettings;
  readinessToken: string | undefined;
  clerk: { jwtKey: string; secretKey: string; issuer: string } | undefined;
} {
  const api = parseApiEnv(env);
  const hosted = isHosted(env);
  const { READINESS_TOKEN } = readEnv(
    z.object({
      OPERATOR_HARNESS: z
        .enum(["false", "true"])
        .refine((value) => !hosted || value === "false")
        .optional(),
      READINESS_TOKEN: z
        .string()
        .regex(/^[A-Za-z0-9_-]{32,256}$/u)
        .optional(),
    }),
    env,
  );
  const clerk = loadClerkEnv(env, hosted);
  const database = parseAppDatabaseEnv(env, api.profile);
  return {
    api,
    database,
    readinessToken: READINESS_TOKEN,
    clerk,
  };
}

function loadClerkEnv(env: NodeJS.ProcessEnv, hosted: boolean) {
  const { AUTH_MODE } = readEnv(
    z.object({
      AUTH_MODE: z
        .enum(["clerk", "fake"])
        .refine((mode) => !hosted || mode === "clerk")
        .optional(),
    }),
    env,
  );
  if (AUTH_MODE !== "clerk") return undefined;
  const config = readEnv(
    z.object({
      CLERK_JWT_KEY: z.string().includes("-----BEGIN PUBLIC KEY-----"),
      CLERK_SECRET_KEY: z.string().min(1),
      CLERK_ISSUER: httpOriginSchema.refine((origin) => origin.startsWith("https://")),
    }),
    env,
  );
  return { jwtKey: config.CLERK_JWT_KEY, secretKey: config.CLERK_SECRET_KEY, issuer: config.CLERK_ISSUER };
}
