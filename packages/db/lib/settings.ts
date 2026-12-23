import { defaultLimits, limitsBounds, resolveProfile, type EnvRecord, type Profile } from "@acme/config";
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
};

const localAppUrl = "postgresql://slides_app:local-app-password@127.0.0.1:5432/slides_local";
const localMigrationUrl = "postgresql://slides_migrator:local-migrator-password@127.0.0.1:5432/slides_local";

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
    appUrl: read("APP_DATABASE_URL", localAppUrl, postgresUrlSchema),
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

export function parseDatabaseEnv(env: EnvRecord, profile: Profile = resolveProfile(env)): DatabaseSettings {
  const app = parseAppDatabaseEnv(env, profile);
  const migrationUrl = parseSetting(profile, {
    name: "MIGRATION_DATABASE_URL",
    raw: env["MIGRATION_DATABASE_URL"],
    localFallback: localMigrationUrl,
    schema: postgresUrlSchema,
  });
  return { ...app, migrationUrl };
}
