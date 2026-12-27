import type { DatabaseClient, DatabasePool } from "./database.ts";

/** What the runtime role can do, named by role only. Contains no URL, host or credential. */
export type RuntimeRoleReport = {
  readonly role: string;
  readonly restricted: boolean;
  readonly attributes: {
    readonly superuser: boolean;
    readonly createRole: boolean;
    readonly createDb: boolean;
    readonly bypassRls: boolean;
    readonly replication: boolean;
  };
  readonly ddl: "refused" | "allowed";
  readonly ledger: "refused" | "readable";
};

type RoleRow = {
  role: string;
  superuser: boolean;
  createRole: boolean;
  createDb: boolean;
  bypassRls: boolean;
  replication: boolean;
};

const roleSql = `
  SELECT rolname AS role, rolsuper AS "superuser", rolcreaterole AS "createRole", rolcreatedb AS "createDb",
    rolbypassrls AS "bypassRls", rolreplication AS replication
  FROM pg_roles WHERE rolname = current_user`;

// Each probe runs in a transaction that is always rolled back, so an allowed probe leaves nothing behind.
const ddlProbes = [
  "CREATE TABLE app.runtime_ddl_probe (id int)",
  "CREATE TABLE public.runtime_ddl_probe (id int)",
  "CREATE SCHEMA runtime_ddl_probe",
];
const ledgerProbe = "SELECT name FROM app.schema_migrations LIMIT 1";
const insufficientPrivilege = "42501";

async function refused(client: DatabaseClient, sql: string): Promise<boolean> {
  await client.query("BEGIN");
  try {
    await client.query(sql);
    return false;
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === insufficientPrivilege) {
      return true;
    }
    throw error;
  } finally {
    await client.query("ROLLBACK");
  }
}

/**
 * Inspects the role the runtime pool connects as. A restricted runtime role has no elevated attributes,
 * cannot create tables or schemas and cannot read the migration ledger.
 */
export async function inspectRuntimeRole(pool: DatabasePool): Promise<RuntimeRoleReport> {
  const client = await pool.connect();
  try {
    const [row] = (await client.query<RoleRow>(roleSql)).rows;
    if (row === undefined) throw new Error("Runtime session reported no role.");
    const { role, ...attributes } = row;
    let ddlRefused = true;
    for (const probe of ddlProbes) ddlRefused = (await refused(client, probe)) && ddlRefused;
    const ledgerRefused = await refused(client, ledgerProbe);
    const elevated = Object.values(attributes).some(Boolean);
    return {
      role,
      restricted: !elevated && ddlRefused && ledgerRefused,
      attributes,
      ddl: ddlRefused ? "refused" : "allowed",
      ledger: ledgerRefused ? "refused" : "readable",
    };
  } finally {
    client.release();
  }
}
