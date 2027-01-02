import { limitKeysFor } from "./limit-consumers.ts";
import { defaultLimits, limitEnvName } from "./limits.ts";

// The parts of the staging declaration that fix API constants.
type ApiConstantSource = {
  readonly environment: string;
  readonly r2: { readonly buckets: { readonly settings: string } };
};

export const databaseLimits = () => ({
  DB_CONNECT_TIMEOUT_MS: String(defaultLimits.dbConnectTimeoutMs),
  DB_IDLE_TIMEOUT_MS: String(defaultLimits.dbIdleTimeoutMs),
  DB_STATEMENT_TIMEOUT_MS: String(defaultLimits.dbStatementTimeoutMs),
  DB_MAX_CONNECTIONS: String(defaultLimits.dbMaxConnections),
});

/** The migration lock settings. Every runner of one database needs the same key, so staging commits the defaults. */
export const migrationLockLimits = () =>
  Object.fromEntries(limitKeysFor("migrationLock").map((key) => [limitEnvName(key), String(defaultLimits[key])]));

/** API variables fixed by the declaration. The Render Blueprint commits them. */
export function stagingApiConstants(declaration: ApiConstantSource): Readonly<Record<string, string>> {
  return {
    APP_ENVIRONMENT: declaration.environment,
    ...databaseLimits(),
    AUTH_MODE: "clerk",
    PUBLIC_SETTINGS_R2_BUCKET: declaration.r2.buckets.settings,
  };
}

/** API variables derived from the owner's inputs. The Render Blueprint marks them for sync and commits no value. */
export const stagingApiDerivedVariables = [
  "APP_DATABASE_TARGET",
  "WORKSPACE_ORIGIN",
  "PUBLIC_SITE_ORIGIN",
  "CLERK_ISSUER",
  "PUBLIC_SETTINGS_R2_ENDPOINT",
  "API_TRUST_PROXY",
  "OPERATIONS_TENANT_ID",
] as const;

export type StagingApiDerivedVariable = (typeof stagingApiDerivedVariables)[number];
