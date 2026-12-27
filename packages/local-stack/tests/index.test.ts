import { expect, test } from "vitest";
import { localDatabaseUrl, localStack } from "../index.ts";

test("publishes the documented loopback ports and local settings copy name", () => {
  expect(localStack).toMatchObject({
    host: "127.0.0.1",
    guestHost: "localhost",
    workspaceHost: "workspace.localhost",
    ports: { site: 4321, web: 5173, api: 3000 },
    publicSettingsCopyName: "slides-public-settings-copy.json",
  });
});

test("owns the local database's name, port and development roles", () => {
  const { name, port, roles } = localStack.database;
  expect([name, port]).toEqual(["slides_local", 5432]);
  expect(Object.entries(roles).map(([role, { user }]) => `${role}:${user}`)).toEqual([
    "admin:slides_admin",
    "migrator:slides_migrator",
    "app:slides_app",
  ]);
  // Development credentials only, and one per role.
  const passwords = Object.values(roles).map(({ password }) => password);
  expect(passwords.every((password) => password.startsWith("local-"))).toBe(true);
  expect(new Set(passwords).size).toBe(3);
  expect(localDatabaseUrl("app")).toBe("postgresql://slides_app:local-app-password@127.0.0.1:5432/slides_local");
  expect(localDatabaseUrl("migrator")).toBe(
    "postgresql://slides_migrator:local-migrator-password@127.0.0.1:5432/slides_local",
  );
});
