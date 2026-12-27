import {
  defaultLimits,
  limitEnvName,
  limitKeysFor,
  limitsBounds,
  limitsFor,
  parseLimitsEnv,
  resolveProfile,
  type ConsumerLimits,
  type EnvRecord,
  type LimitsConfig,
  type Profile,
} from "@acme/config";
import { ValidationFailure } from "@acme/errors";
import { z } from "zod";

export const postgresUrlSchema = z
  .string()
  .max(2_048)
  .refine((value) => {
    try {
      const url = new URL(value);
      return (
        (url.protocol === "postgres:" || url.protocol === "postgresql:") &&
        url.hostname.length > 0 &&
        url.pathname.length > 1
      );
    } catch {
      return false;
    }
  });

const boundedInt = (bounds: { min: number; max: number }) =>
  z.string().regex(/^\d+$/u).transform(Number).pipe(z.number().int().min(bounds.min).max(bounds.max));

export type AppDatabaseSettings = {
  readonly profile: Profile;
  readonly appUrl: string;
  readonly connectTimeoutMs: number;
  readonly idleTimeoutMs: number;
  readonly statementTimeoutMs: number;
  readonly maxConnections: number;
};

export type DatabaseSettings = AppDatabaseSettings & {
  readonly migrationUrl: string;
  /** The advisory lock every migration runner of this database takes before reading the ledger. */
  readonly migrationLock: Readonly<ConsumerLimits["migrationLock"]>;
};

const localAppUrl = "postgresql://slides_app:local-app-password@127.0.0.1:5432/slides_local";
const localMigrationUrl = "postgresql://slides_migrator:local-migrator-password@127.0.0.1:5432/slides_local";
const loopbackHosts = new Set(["127.0.0.1", "localhost", "[::1]"]);
const permittedConnectionParameters = new Set(["sslmode", "channel_binding"]);

function readDatabaseUrl(env: EnvRecord, profile: Profile, name: string, localFallback: string): string {
  const value = parseSetting(profile, { name, raw: env[name], localFallback, schema: postgresUrlSchema });
  const environment = env["APP_ENVIRONMENT"];
  if (environment === undefined) return value;

  const url = new URL(value);
  const loopback = loopbackHosts.has(url.hostname.toLowerCase());
  if ([...url.searchParams.keys()].some((key) => !permittedConnectionParameters.has(key))) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: [name] });
  }
  if (environment === "local" || environment === "ci") {
    if (!loopback) throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: [name] });
    return value;
  }

  const targetField = name.replace(/_URL$/u, "_TARGET");
  const target = env[targetField];
  if (!target) throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: [targetField] });
  if (loopback || target !== `${url.host}${url.pathname}`) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: [name] });
  }
  return value;
}

function parseSetting<T>(
  profile: Profile,
  options: {
    name: string;
    raw: string | undefined;
    localFallback: string;
    schema: z.ZodType<T>;
  },
): T {
  const value = options.raw ?? (profile === "local" ? options.localFallback : undefined);
  const result = value === undefined ? undefined : options.schema.safeParse(value);
  if (result === undefined || !result.success) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: [options.name] });
  }
  return result.data;
}

export function parseAppDatabaseEnv(env: EnvRecord, profile: Profile = resolveProfile(env)): AppDatabaseSettings {
  const read = <T>(name: string, localFallback: string, schema: z.ZodType<T>) =>
    parseSetting(profile, { name, raw: env[name], localFallback, schema });
  return {
    profile,
    appUrl: readDatabaseUrl(env, profile, "APP_DATABASE_URL", localAppUrl),
    connectTimeoutMs: read(
      "DB_CONNECT_TIMEOUT_MS",
      String(defaultLimits.dbConnectTimeoutMs),
      boundedInt(limitsBounds.dbConnectTimeoutMs),
    ),
    idleTimeoutMs: read(
      "DB_IDLE_TIMEOUT_MS",
      String(defaultLimits.dbIdleTimeoutMs),
      boundedInt(limitsBounds.dbIdleTimeoutMs),
    ),
    statementTimeoutMs: read(
      "DB_STATEMENT_TIMEOUT_MS",
      String(defaultLimits.dbStatementTimeoutMs),
      boundedInt(limitsBounds.dbStatementTimeoutMs),
    ),
    maxConnections: read(
      "DB_MAX_CONNECTIONS",
      String(defaultLimits.dbMaxConnections),
      boundedInt(limitsBounds.dbMaxConnections),
    ),
  };
}

export function formatDatabaseError(error: unknown, fallback = "Database command failed"): string {
  if (typeof error === "object" && error !== null && "fields" in error && Array.isArray(error.fields)) {
    return `Invalid configuration. Supply valid values within configured bounds. Fields: ${error.fields.join(", ")}`;
  }
  return error instanceof Error ? error.message : fallback;
}

// Hosted runtimes reach the pooled endpoint as the runtime role; only migrations use the direct endpoint and role.
function assertSeparateMigrationAccess(env: EnvRecord, appUrl: string, migrationUrl: string): void {
  const environment = env["APP_ENVIRONMENT"];
  if (environment !== "staging" && environment !== "production") return;
  const app = new URL(appUrl);
  const migration = new URL(migrationUrl);
  if (app.username === migration.username || app.host === migration.host) {
    throw new ValidationFailure({
      code: "VALIDATION_ERROR",
      fields: ["APP_DATABASE_URL", "MIGRATION_DATABASE_URL"],
    });
  }
}

export function parseDatabaseEnv(env: EnvRecord, profile: Profile = resolveProfile(env)): DatabaseSettings {
  const app = parseAppDatabaseEnv(env, profile);
  const migrationUrl = readDatabaseUrl(env, profile, "MIGRATION_DATABASE_URL", localMigrationUrl);
  assertSeparateMigrationAccess(env, app.appUrl, migrationUrl);
  return { ...app, migrationUrl, migrationLock: readMigrationLock(env, profile) };
}

// Every runner of one database must share the key, so hosted profiles name all three settings instead of relying on defaults.
function readMigrationLock(env: EnvRecord, profile: Profile): ConsumerLimits["migrationLock"] {
  const values: Partial<LimitsConfig> = {};
  const invalid: string[] = [];
  for (const key of limitKeysFor("migrationLock")) {
    const name = limitEnvName(key);
    const raw = env[name];
    if (raw === undefined) {
      if (profile !== "local") invalid.push(name);
      continue;
    }
    try {
      values[key] = parseLimitsEnv({ [name]: raw })[key];
    } catch {
      // parseLimitsEnv applies the bounds in limitsBounds. The typed failure below names the field for the CLI.
      invalid.push(name);
    }
  }
  if (invalid.length > 0) throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: invalid });
  return limitsFor("migrationLock", { ...defaultLimits, ...values });
}
