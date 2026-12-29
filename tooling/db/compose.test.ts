import { localDatabase, localStack } from "@acme/local-stack";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const read = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");
const { image, port, name, roles } = localDatabase;

test("starts the compose database with the image, name, port and admin role that local-stack owns", () => {
  const compose = read("./compose.yaml");
  const setting = (key: string) => new RegExp(`^\\s+${key}: (.+)$`, "mu").exec(compose)?.[1];
  expect([setting("POSTGRES_DB"), setting("POSTGRES_USER"), setting("POSTGRES_PASSWORD")]).toEqual([
    name,
    roles.admin.user,
    roles.admin.password,
  ]);
  expect(setting("image")).toBe(image);
  expect(compose).toContain(`- "${localStack.host}:${port}:5432"`);
  expect(compose).toContain(`pg_isready -U ${roles.admin.user} -d ${name}`);
});

test("creates exactly the migrator and app roles that local-stack owns, on its database", () => {
  const sql = read("./init-db.sql");
  const created = [...sql.matchAll(/CREATE ROLE (\w+) LOGIN PASSWORD '([^']*)'/gu)].map(([, user, password]) => ({
    user,
    password,
  }));
  expect(created).toEqual([roles.migrator, roles.app]);
  expect(new Set([...sql.matchAll(/DATABASE (\w+)/gu)].map(([, database]) => database))).toEqual(new Set([name]));
});
