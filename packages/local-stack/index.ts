export const localStack = {
  host: "127.0.0.1",
  // Same site as the workspace for SameSite=Lax, but the host-only session cookie stays on the workspace.
  siteHost: "site.workspace.localhost",
  guestHost: "localhost",
  workspaceHost: "workspace.localhost",
  ports: { site: 4321, web: 5173, api: 3000 },
  /** File name of the local public settings copy inside the OS temporary directory. */
  publicSettingsCopyName: "slides-public-settings-copy.json",
} as const;

/**
 * The local Postgres of `tooling/db/compose.yaml`. Development credentials only: hosted profiles refuse a loopback
 * database, and a test keeps `compose.yaml` and `init-db.sql` in step with these values. Kept apart from `localStack`,
 * which app bundles import, so that only `@acme/db`, `tooling/db` and tests ever carry the passwords.
 */
export const localDatabase = {
  image: "postgres:18",
  port: 5432,
  name: "slides_local",
  roles: {
    admin: { user: "slides_admin", password: "local-dev-password" },
    migrator: { user: "slides_migrator", password: "local-migrator-password" },
    app: { user: "slides_app", password: "local-app-password" },
  },
} as const;

/** The connection URL of a local database role. A throwaway copy of the database listens on another port. */
export function localDatabaseUrl(role: "app" | "migrator", port: number = localDatabase.port): string {
  const { name, roles } = localDatabase;
  const { user, password } = roles[role];
  return `postgresql://${user}:${password}@${localStack.host}:${port}/${name}`;
}
