import { clerkWebhookSigningSecretSchema, webhookSigningSecretSchema } from "@acme/auth";
import { parseAppDatabaseEnv, type AppDatabaseSettings } from "@acme/db";
import {
  httpOriginSchema,
  parseApiEnv,
  parseApiTrustProxyEnv,
  parseOperationsTenantEnv,
  parseReleaseIdentity,
  resolveEnvironment,
  type ApiEnv,
  type ApiTrustProxy,
} from "@acme/config";
import type { TenantId } from "@acme/ids";
import { objectBucketBindingSchema, type ObjectBucketBinding } from "@acme/storage";
import { z } from "zod";
import { isAbsolute } from "node:path";

export function isHosted(env: NodeJS.ProcessEnv): boolean {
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

const sentryDsn = z
  .url({ protocol: /^https$/u })
  .transform((value) => new URL(value))
  .refine(
    (url) =>
      /^(?:[a-z0-9-]+\.)+sentry\.io$/u.test(url.hostname) &&
      url.port === "" &&
      url.password === "" &&
      url.search === "" &&
      url.hash === "" &&
      /^[a-f0-9]{32}$/u.test(url.username) &&
      /^\/\d+$/u.test(url.pathname),
  );

const dodoLiveKeyPattern = /^(?:dodo_|sk_)?live_/u;
const dodoTestKeyPattern = /^(?:dodo_|sk_)?test_/u;

function isValidDodoKeyMode(key: string, production: boolean): boolean {
  return production ? !dodoTestKeyPattern.test(key) : !dodoLiveKeyPattern.test(key);
}

export function loadDodoKey(env: NodeJS.ProcessEnv) {
  const production = resolveEnvironment(env) === "production";
  return readEnv(
    z.object({
      DODO_API_KEY: z
        .string()
        .trim()
        .min(1)
        .refine((key) => isValidDodoKeyMode(key, production))
        .optional(),
    }),
    env,
  ).DODO_API_KEY;
}

/** The Brevo key with the sender it needs. Without a key, queued email waits. */
export function loadBrevoEnv(env: NodeJS.ProcessEnv) {
  const { BREVO_API_KEY: apiKey } = readEnv(z.object({ BREVO_API_KEY: z.string().trim().min(1).optional() }), env);
  if (apiKey === undefined) return undefined;
  const sender = readEnv(
    z.object({
      BREVO_SENDER_NAME: z
        .string()
        .trim()
        .min(1)
        .max(70)
        .regex(/^\P{C}+$/u),
      BREVO_SENDER_EMAIL: z.email(),
    }),
    env,
  );
  return { apiKey, sender: { name: sender.BREVO_SENDER_NAME, email: sender.BREVO_SENDER_EMAIL } };
}

export function loadSentryEnv(env: NodeJS.ProcessEnv) {
  const { SENTRY_DSN: dsn } = readEnv(z.object({ SENTRY_DSN: sentryDsn.optional() }), env);
  if (dsn === undefined) return undefined;
  return { endpoint: `${dsn.origin}/api${dsn.pathname}/envelope/`, publicKey: dsn.username };
}

const settingsBucketEnvSchema = z.object({
  PUBLIC_SETTINGS_R2_ENDPOINT: objectBucketBindingSchema.shape.endpoint,
  PUBLIC_SETTINGS_R2_BUCKET: objectBucketBindingSchema.shape.bucket,
  PUBLIC_SETTINGS_R2_ACCESS_KEY_ID: z.string().min(1),
  PUBLIC_SETTINGS_R2_SECRET_ACCESS_KEY: z.string().min(1),
});

/** The private settings bucket. Its variables and credentials are separate from the tenant-object bucket's. */
export function loadSettingsBucketEnv(env: NodeJS.ProcessEnv, required = false): ObjectBucketBinding | undefined {
  const unset = Object.keys(settingsBucketEnvSchema.shape).every((name) => env[name] === undefined);
  if (unset && !required) return undefined;
  const parsed = readEnv(settingsBucketEnvSchema, env);
  return {
    endpoint: parsed.PUBLIC_SETTINGS_R2_ENDPOINT,
    bucket: parsed.PUBLIC_SETTINGS_R2_BUCKET,
    credentials: {
      accessKeyId: parsed.PUBLIC_SETTINGS_R2_ACCESS_KEY_ID,
      secretAccessKey: parsed.PUBLIC_SETTINGS_R2_SECRET_ACCESS_KEY,
    },
  };
}

export function loadApiEnv(env: NodeJS.ProcessEnv = process.env): {
  api: ApiEnv;
  trustProxy: ApiTrustProxy;
  database: AppDatabaseSettings;
  operationsTenantId: TenantId | undefined;
  release: string | undefined;
  clerk: { jwtKey: string; secretKey: string; issuer: string } | undefined;
} {
  const api = parseApiEnv(env);
  const clerk = loadClerkEnv(env);
  const release = parseReleaseIdentity(env);
  const database = parseAppDatabaseEnv(env, api.profile);
  return {
    api,
    trustProxy: parseApiTrustProxyEnv(env),
    database,
    operationsTenantId: parseOperationsTenantEnv(env),
    release,
    clerk,
  };
}

function loadClerkEnv(env: NodeJS.ProcessEnv) {
  const { AUTH_MODE } = readEnv(z.object({ AUTH_MODE: z.literal("clerk").optional() }), env);
  if (AUTH_MODE === undefined) return undefined;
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

export function loadUpstashEnv(env: NodeJS.ProcessEnv, apiBaseUrl: string | undefined) {
  if (apiBaseUrl === undefined && env["UPSTASH_REDIS_REST_TOKEN"] === undefined) return undefined;
  if (apiBaseUrl === undefined) throw new Error("Invalid configuration. Fields: UPSTASH_API_BASE_URL");
  const credentials = readEnv(z.object({ UPSTASH_REDIS_REST_TOKEN: z.string().min(1) }), env);
  return { apiBaseUrl, token: credentials.UPSTASH_REDIS_REST_TOKEN };
}

export function loadClerkWebhookEnv(env: NodeJS.ProcessEnv) {
  const { CLERK_WEBHOOK_SIGNING_SECRET: signingSecret } = readEnv(
    z.object({ CLERK_WEBHOOK_SIGNING_SECRET: clerkWebhookSigningSecretSchema.optional() }),
    env,
  );
  if (signingSecret === undefined) return undefined;
  const tenantId = parseOperationsTenantEnv(env);
  if (tenantId === undefined) throw new Error("Invalid configuration. Fields: OPERATIONS_TENANT_ID");
  return { signingSecret, tenantId };
}

export function loadDodoWebhookEnv(env: NodeJS.ProcessEnv) {
  const { DODO_WEBHOOK_SIGNING_SECRET: signingSecret } = readEnv(
    z.object({ DODO_WEBHOOK_SIGNING_SECRET: webhookSigningSecretSchema.optional() }),
    env,
  );
  if (signingSecret === undefined) return undefined;
  const tenantId = parseOperationsTenantEnv(env);
  if (tenantId === undefined) throw new Error("Invalid configuration. Fields: OPERATIONS_TENANT_ID");
  return { signingSecret, tenantId };
}
