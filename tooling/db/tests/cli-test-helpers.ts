import { createDatabase, parseAppDatabaseEnv, provisionAccount } from "@acme/db";
import { expect, onTestFinished } from "vitest";
import { createMigratedPglitePool } from "../../../tests/fakes/runtime-config-harness.ts";

export async function setupCliTest(params: { env: Record<string, string>; now: Date; subject: string }) {
  const pool = await createMigratedPglitePool();
  onTestFinished(() => pool.end());
  const db = createDatabase(parseAppDatabaseEnv(params.env), pool);
  const account = await provisionAccount(pool, {
    provider: "clerk",
    subject: params.subject,
    settings: {},
    now: params.now,
  });
  const output: string[] = [];
  const options = {
    env: params.env,
    now: () => params.now,
    openDatabase: (settings: { appUrl: string; migrationUrl: string }) => {
      expect(settings.appUrl).toBe(settings.migrationUrl);
      return { ...db, close: () => Promise.resolve() };
    },
    write: (message: string) => output.push(message),
  };
  return { db, userId: account.userId, tenantId: account.tenantId, output, options };
}

export function failOpenDatabase(message: string) {
  return () => {
    throw new Error(message);
  };
}
