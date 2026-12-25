import { expect, test } from "vitest";
import { selectCompatibilitySuites, type ChangedFile } from "./change-selection.ts";

const changed = (path: string, after = "", before = after): ChangedFile => ({ path, before, after });

test("each database-sensitive class selects Postgres 18 and names the class and file", () => {
  const cases: Array<[ChangedFile, string]> = [
    [changed("packages/db/migrations/0004_decks.sql", "CREATE TABLE app.deck ();"), "migration"],
    [changed("packages/db/tests/fixtures/migrations/0004_fixture.sql"), "migration"],
    [changed("packages/db/lib/database.ts", "export const pool = 1;"), "database code"],
    [
      changed("apps/api/src/deck-routes.ts", "await sql`SELECT * FROM app.deck WHERE tenant_id = ${id}`;"),
      "tenant isolation",
    ],
    [changed("apps/api/src/deck-store.ts", 'import { createDatabase } from "@acme/db";\n'), "persistence"],
    [changed("apps/api/package.json", '{ "pg": "8.17.0" }', '{ "pg": "8.16.3" }'), "database dependency"],
    [
      changed("pnpm-lock.yaml", "  drizzle-orm@0.45.5(pg@8.16.3):\n", "  drizzle-orm@0.45.4(pg@8.16.3):\n"),
      "database dependency",
    ],
    [changed("packages/config/lib/settings.ts", "export const limit = 2;"), "configuration"],
    [changed("apps/api/src/env.ts", 'const url = env["APP_DATABASE_URL"];'), "configuration"],
    [changed("tooling/db/compose.yaml", "image: postgres:18"), "test infrastructure"],
    [changed("tests/fakes/pglite-pool.ts", "export const pool = 1;"), "test infrastructure"],
    [changed(".github/workflows/complexity.yml", "on: pull_request"), "test infrastructure"],
  ];
  for (const [file, label] of cases) {
    expect(selectCompatibilitySuites([file]).postgres, file.path).toContain(`${label}: ${file.path}`);
  }
});

test("a deleted persistence module still selects Postgres 18 from its previous content", () => {
  const deleted = { path: "apps/api/src/old-store.ts", before: 'import { x } from "@acme/db";' };
  expect(selectCompatibilitySuites([deleted]).postgres).toEqual(["persistence: apps/api/src/old-store.ts"]);
});

test("an API-only change selects the contract suite without Postgres 18", () => {
  expect(
    selectCompatibilitySuites([
      changed("packages/api-contract/lib/workspace.ts", "export const route = '/workspace/theme';"),
      changed("tooling/openapi/generate-openapi.ts", "export {};"),
    ]),
  ).toEqual({
    postgres: [],
    api: [
      "API contract: packages/api-contract/lib/workspace.ts",
      "API contract: tooling/openapi/generate-openapi.ts",
    ],
  });
  expect(selectCompatibilitySuites([changed("apps/api/src/cors.ts", "export const origins = [];")])).toEqual({
    postgres: [],
    api: ["API service: apps/api/src/cors.ts"],
  });
});

test("a combined change selects both suites", () => {
  expect(
    selectCompatibilitySuites([
      changed("packages/db/migrations/0004_decks.sql", "CREATE TABLE app.deck ();"),
      changed("apps/api/src/deck-routes.ts", "export const routes = [];"),
    ]),
  ).toEqual({
    postgres: ["migration: packages/db/migrations/0004_decks.sql"],
    api: ["API service: apps/api/src/deck-routes.ts"],
  });
  expect(selectCompatibilitySuites([changed("packages/config/lib/limits.ts", "export {};")])).toEqual({
    postgres: ["configuration: packages/config/lib/limits.ts"],
    api: ["API contract: packages/config/lib/limits.ts"],
  });
});

test("unrelated changes, documentation and dependency bumps outside the database select nothing", () => {
  expect(
    selectCompatibilitySuites([
      changed("apps/web/src/workspace-screen.tsx", "export const tenantId = 1;"),
      changed("packages/ui/lib/button.tsx", "export {};"),
      changed("packages/db/README.md", "Uses @acme/db and tenant_id."),
      changed("docs/testing.md", "APP_DATABASE_URL"),
      changed("package.json", '{ "vitest": "5.1.3" }', '{ "vitest": "5.1.2" }'),
      changed("pnpm-lock.yaml", "  vitest@5.1.3:\n  pg@8.16.3:\n", "  vitest@5.1.2:\n  pg@8.16.3:\n"),
    ]),
  ).toEqual({ postgres: [], api: [] });
  expect(selectCompatibilitySuites([])).toEqual({ postgres: [], api: [] });
});
