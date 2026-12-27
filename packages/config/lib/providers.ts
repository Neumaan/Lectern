import { z } from "zod";
import providerDefaults from "../defaults/providers.json" with { type: "json" };
import { isHosted, type EnvRecord } from "./deployment-settings.ts";
import { limitEnvName, parseBoundedIntEnv } from "./limits.ts";

/** Reviewed ceilings for provider call budgets. GET calls retry up to `maxAttempts`; other methods never retry. */
const providerBounds = {
  clerk: { deadlineMs: { min: 100, max: 10_000 }, maxAttempts: { min: 1, max: 3 } },
  r2: { deadlineMs: { min: 500, max: 60_000 }, maxAttempts: { min: 1, max: 3 } },
  render: { deadlineMs: { min: 500, max: 60_000 }, maxAttempts: { min: 1, max: 3 } },
  infisical: { deadlineMs: { min: 500, max: 60_000 }, maxAttempts: { min: 1, max: 3 } },
  /** The keep-awake Worker's liveness ping. A retry would hide a missed run, so it never retries. */
  keepAwake: { deadlineMs: { min: 100, max: 30_000 }, maxAttempts: { min: 1, max: 1 } },
} as const;

type BudgetBounds = (typeof providerBounds)[keyof typeof providerBounds];

const budgetSchema = (bounds: BudgetBounds) =>
  z
    .object({
      deadlineMs: z.number().int().min(bounds.deadlineMs.min).max(bounds.deadlineMs.max),
      maxAttempts: z.number().int().min(bounds.maxAttempts.min).max(bounds.maxAttempts.max),
    })
    .strict();

function isEndpoint(value: string, hosted: boolean): boolean {
  const url = URL.parse(value);
  if (url === null || url.username || url.password || url.search || url.hash) return false;
  return url.protocol === "https:" || (!hosted && url.protocol === "http:");
}

const endpointSchema = z
  .string()
  .refine((value) => isEndpoint(value, true))
  .transform((value) => value.replace(/\/+$/u, ""));

const providersSchema = z
  .object({
    clerk: budgetSchema(providerBounds.clerk).extend({ apiBaseUrl: endpointSchema }).strict(),
    r2: budgetSchema(providerBounds.r2),
    // The staging operator tooling calls these two; no app does.
    render: budgetSchema(providerBounds.render).extend({ apiBaseUrl: endpointSchema }).strict(),
    infisical: budgetSchema(providerBounds.infisical).extend({ apiBaseUrl: endpointSchema }).strict(),
    // Our own Worker's ping, not a third-party provider. One attempt is its type, not only its bound.
    keepAwake: budgetSchema(providerBounds.keepAwake)
      .extend({ maxAttempts: z.literal(providerBounds.keepAwake.maxAttempts.max) })
      .strict(),
  })
  .strict();

export type ProvidersConfig = z.infer<typeof providersSchema>;

export const defaultProviders: ProvidersConfig = providersSchema.parse(providerDefaults);

function readBudget(env: EnvRecord, provider: keyof typeof providerBounds) {
  const defaults = defaultProviders[provider];
  const budget: Record<"deadlineMs" | "maxAttempts", number> = {
    deadlineMs: defaults.deadlineMs,
    maxAttempts: defaults.maxAttempts,
  };
  for (const option of ["deadlineMs", "maxAttempts"] as const) {
    const name = `${limitEnvName(provider)}_${limitEnvName(option)}`;
    const raw = env[name];
    if (raw !== undefined) budget[option] = parseBoundedIntEnv(name, raw, providerBounds[provider][option]);
  }
  return budget;
}

/** Reads an endpoint env var, HTTPS-only in hosted environments. Without a fallback the var is required. */
export function readEndpoint(env: EnvRecord, name: string, fallback?: string): string {
  const raw = env[name];
  if (raw === undefined && fallback !== undefined) return fallback;
  const hosted = isHosted(env);
  if (raw === undefined || !isEndpoint(raw, hosted)) {
    const scheme = hosted ? "an HTTPS" : "an HTTP or HTTPS";
    throw new Error(`Invalid ${name}. Supply ${scheme} URL without credentials, query or fragment.`);
  }
  return raw.replace(/\/+$/u, "");
}

function readService<P extends "clerk" | "render" | "infisical">(env: EnvRecord, provider: P) {
  const name = `${provider.toUpperCase()}_API_BASE_URL`;
  return {
    ...readBudget(env, provider),
    apiBaseUrl: readEndpoint(env, name, defaultProviders[provider].apiBaseUrl),
  };
}

/** Non-secret provider settings for one environment. Credentials stay in each app's env module or operator shell. */
export function parseProvidersEnv(env: EnvRecord): ProvidersConfig {
  return {
    clerk: readService(env, "clerk"),
    r2: readBudget(env, "r2"),
    render: readService(env, "render"),
    infisical: readService(env, "infisical"),
    keepAwake: providersSchema.shape.keepAwake.parse(readBudget(env, "keepAwake")),
  };
}
