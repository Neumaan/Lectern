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
  expect(localStack.database).toEqual({
    port: 5432,
    name: "slides_local",
    roles: {
      admin: { user: "slides_admin", password: "local-dev-password" },
      migrator: { user: "slides_migrator", password: "local-migrator-password" },
      app: { user: "slides_app", password: "local-app-password" },
    },
  });
  expect(localDatabaseUrl("app")).toBe("postgresql://slides_app:local-app-password@127.0.0.1:5432/slides_local");
  expect(localDatabaseUrl("migrator")).toBe(
    "postgresql://slides_migrator:local-migrator-password@127.0.0.1:5432/slides_local",
  );
});
