import { ValidationFailure } from "@acme/errors";
import type { Profile } from "@acme/config";
import { localDatabase } from "@acme/local-stack";
import type { MigrationExecutor } from "./migrate.ts";
import { postgresUrlSchema } from "./settings.ts";

export type ResetPolicy = {
  readonly allowedDatabases: ReadonlySet<string>;
  readonly appRole: string;
  readonly migratorRole: string;
};

const { name: localDatabaseName, roles: localRoles } = localDatabase;

export const localResetPolicy: ResetPolicy = {
  allowedDatabases: new Set([localDatabaseName, `${localDatabaseName}_test`, "slides_test"]),
  appRole: localRoles.app.user,
  migratorRole: localRoles.migrator.user,
};

const loopbackHosts = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);
const roleNamePattern = /^[a-z_][a-z0-9_]*$/u;

function resetSchemaSql(policy: ResetPolicy): string {
  if (!roleNamePattern.test(policy.appRole) || !roleNamePattern.test(policy.migratorRole)) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["appRole", "migratorRole"] });
  }
  return `
    DROP SCHEMA IF EXISTS app CASCADE;
    CREATE SCHEMA app;
    REVOKE ALL ON SCHEMA app FROM PUBLIC;
    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${policy.appRole}') THEN
        GRANT USAGE ON SCHEMA app TO ${policy.appRole};
        ALTER DEFAULT PRIVILEGES FOR ROLE ${policy.migratorRole} IN SCHEMA app
          GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${policy.appRole};
        ALTER DEFAULT PRIVILEGES FOR ROLE ${policy.migratorRole} IN SCHEMA app
          REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
        ALTER DEFAULT PRIVILEGES FOR ROLE ${policy.migratorRole} IN SCHEMA app
          GRANT EXECUTE ON FUNCTIONS TO ${policy.appRole};
      END IF;
    END $$;
  `;
}

export function isAllowedResetTarget(
  url: string,
  profile: Profile,
  policy: ResetPolicy = localResetPolicy,
): boolean {
  if (profile !== "local" || !postgresUrlSchema.safeParse(url).success) return false;
  const parsed = new URL(url);
  if (parsed.search.length > 0) return false;
  return loopbackHosts.has(parsed.hostname) && policy.allowedDatabases.has(parsed.pathname.slice(1));
}

export async function resetDevelopmentDatabase(
  executor: MigrationExecutor,
  url: string,
  profile: Profile,
  policy: ResetPolicy = localResetPolicy,
): Promise<void> {
  if (!isAllowedResetTarget(url, profile, policy)) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["MIGRATION_DATABASE_URL"] });
  }
  const rows = await executor.query<{ name: string }>("SELECT current_database() AS name");
  const currentDatabase = rows[0]?.name;
  if (currentDatabase === undefined || !policy.allowedDatabases.has(currentDatabase)) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["MIGRATION_DATABASE_URL"] });
  }
  await executor.inTransaction(resetSchemaSql(policy));
}
