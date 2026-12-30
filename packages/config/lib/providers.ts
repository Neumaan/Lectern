import { z } from "zod";
import providerDefaults from "../defaults/providers.json" with { type: "json" };
import { isHosted, type EnvRecord } from "./deployment-settings.ts";
import { limitsFor, type ConsumerLimits } from "./limit-consumers.ts";
import { limitEnvName, parseBoundedIntEnv, parseLimitsEnv, type LimitsConfig } from "./limits.ts";

/** Reviewed ceilings for provider call budgets. GET calls retry up to `maxAttempts`; other methods never retry. */
const providerBounds = {
  dodo: { deadlineMs: { min: 100, max: 10_000 }, maxAttempts: { min: 1, max: 3 } },
  /** A send is a POST, so one call makes one attempt. The email queue sends again later. */
  brevo: { deadlineMs: { min: 100, max: 10_000 }, maxAttempts: { min: 1, max: 1 } },
  clerk: { deadlineMs: { min: 100, max: 10_000 }, maxAttempts: { min: 1, max: 3 } },
  r2: { deadlineMs: { min: 500, max: 60_000 }, maxAttempts: { min: 1, max: 3 } },
  sentry: { deadlineMs: { min: 100, max: 5_000 }, maxAttempts: { min: 1, max: 1 } },
  render: { deadlineMs: { min: 500, max: 60_000 }, maxAttempts: { min: 1, max: 3 } },
  cloudflare: { deadlineMs: { min: 500, max: 30_000 }, maxAttempts: { min: 1, max: 1 } },
  infisical: { deadlineMs: { min: 500, max: 60_000 }, maxAttempts: { min: 1, max: 3 } },
  /** The keep-awake Worker's liveness ping. A retry would hide a missed run, so it never retries. */
  keepAwake: { deadlineMs: { min: 100, max: 30_000 }, maxAttempts: { min: 1, max: 1 } },
  /** Each rate-limit check is one script call that records a hit, so it is never repeated. */
  upstash: { deadlineMs: { min: 50, max: 5_000 }, maxAttempts: { min: 1, max: 1 } },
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
    // `checkoutOrigin` is where Dodo hosts its payment pages. Test and live mode each have their own.
    dodo: budgetSchema(providerBounds.dodo)
      .extend({ apiBaseUrl: endpointSchema, checkoutOrigin: endpointSchema })
      .strict(),
    brevo: budgetSchema(providerBounds.brevo).extend({ apiBaseUrl: endpointSchema }).strict(),
    clerk: budgetSchema(providerBounds.clerk).extend({ apiBaseUrl: endpointSchema }).strict(),
    r2: budgetSchema(providerBounds.r2),
    sentry: budgetSchema(providerBounds.sentry),
    // The staging operator tooling calls these two; no app does.
    render: budgetSchema(providerBounds.render).extend({ apiBaseUrl: endpointSchema }).strict(),
    cloudflare: budgetSchema(providerBounds.cloudflare).extend({ apiBaseUrl: endpointSchema }).strict(),
    infisical: budgetSchema(providerBounds.infisical).extend({ apiBaseUrl: endpointSchema }).strict(),
    // Our own Worker's ping, not a third-party provider. One attempt is its type, not only its bound.
    keepAwake: budgetSchema(providerBounds.keepAwake)
      .extend({ maxAttempts: z.literal(providerBounds.keepAwake.maxAttempts.max) })
      .strict(),
    // Each environment has its own Upstash database, so the endpoint has no default. The token is a secret.
    upstash: budgetSchema(providerBounds.upstash).extend({ apiBaseUrl: endpointSchema.optional() }).strict(),
  })
  .strict();

export type ProvidersConfig = z.infer<typeof providersSchema>;

export const defaultProviders: ProvidersConfig = providersSchema.parse(providerDefaults);

const budgetOptions = ["deadlineMs", "maxAttempts"] as const;

/** The env var of one budget option: `KEEP_AWAKE_DEADLINE_MS`, or `HTTP_MAX_ATTEMPTS` for the process budget. */
function budgetEnvName(owner: keyof typeof providerBounds | "http", option: (typeof budgetOptions)[number]) {
  return `${limitEnvName(owner)}_${limitEnvName(option)}`;
}

function readBudget(env: EnvRecord, provider: keyof typeof providerBounds) {
  const defaults = defaultProviders[provider];
  const budget: Record<"deadlineMs" | "maxAttempts", number> = {
    deadlineMs: defaults.deadlineMs,
    maxAttempts: defaults.maxAttempts,
  };
  for (const option of budgetOptions) {
    const name = budgetEnvName(provider, option);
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

function readService<P extends "dodo" | "brevo" | "clerk" | "render" | "infisical" | "cloudflare">(
  env: EnvRecord,
  provider: P,
) {
  const name = `${limitEnvName(provider)}_API_BASE_URL`;
  return {
    ...readBudget(env, provider),
    apiBaseUrl: readEndpoint(env, name, defaultProviders[provider].apiBaseUrl),
  };
}

/** The Upstash budget, with the endpoint only when the environment sets one. */
function readUpstash(env: EnvRecord): ProvidersConfig["upstash"] {
  const name = "UPSTASH_API_BASE_URL";
  const budget = readBudget(env, "upstash");
  return env[name] === undefined ? budget : { ...budget, apiBaseUrl: readEndpoint(env, name) };
}

/** The keep-awake ping's own budget. Its Worker reads no other provider, so it bundles no other provider's names. */
export function parseKeepAwakeBudget(env: EnvRecord): ProvidersConfig["keepAwake"] {
  return providersSchema.shape.keepAwake.parse(readBudget(env, "keepAwake"));
}

/** Non-secret provider settings for one environment. Credentials stay in each app's env module or operator shell. */
export function parseProvidersEnv(env: EnvRecord): ProvidersConfig {
  return {
    dodo: {
      ...readService(env, "dodo"),
      checkoutOrigin: readEndpoint(env, "DODO_CHECKOUT_ORIGIN", defaultProviders.dodo.checkoutOrigin),
    },
    brevo: readService(env, "brevo"),
    clerk: readService(env, "clerk"),
    r2: readBudget(env, "r2"),
    sentry: readBudget(env, "sentry"),
    render: readService(env, "render"),
    cloudflare: readService(env, "cloudflare"),
    infisical: readService(env, "infisical"),
    keepAwake: parseKeepAwakeBudget(env),
    upstash: readUpstash(env),
  };
}

/** A provider budget above the process HTTP budget. The process refuses to start rather than clamp it. */
export class ProviderBudgetError extends Error {
  readonly code = "PROVIDER_BUDGET_EXCEEDS_HTTP_BUDGET";
  readonly providerVariable: string;
  readonly httpVariable: string;
  constructor(providerVariable: string, httpVariable: string) {
    super(`Invalid ${providerVariable}. It must not exceed ${httpVariable}, the process HTTP budget.`);
    this.name = "ProviderBudgetError";
    this.providerVariable = providerVariable;
    this.httpVariable = httpVariable;
  }
}

/**
 * A provider a process calls within its HTTP budget. The keep-awake ping is exempt: its Worker runs in its own
 * process with no HTTP budget and makes a single attempt (phase 5 decision D-036).
 */
type OutboundProvider = Exclude<keyof ProvidersConfig, "keepAwake">;

/**
 * The parsed limits, the process HTTP budget and the provider settings for one process. A deadline or attempt
 * count of a provider in `called` above the HTTP budget is a configuration error (phase 5 decision D-036), never
 * silently lowered. Providers the process does not call are not checked.
 */
export function parseOutboundEnv<P extends OutboundProvider>(
  env: EnvRecord,
  called: readonly P[],
): { limits: LimitsConfig; http: ConsumerLimits["http"]; providers: Pick<ProvidersConfig, P> } {
  const limits = parseLimitsEnv(env);
  const http = limitsFor("http", limits);
  const providers = parseProvidersEnv(env);
  for (const provider of called) {
    for (const option of budgetOptions) {
      if (providers[provider][option] > http[option]) {
        throw new ProviderBudgetError(budgetEnvName(provider, option), budgetEnvName("http", option));
      }
    }
  }
  return { limits, http, providers };
}
