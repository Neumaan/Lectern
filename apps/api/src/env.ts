import { parseAppDatabaseEnv, type AppDatabaseSettings } from "@acme/db";
import { parseApiEnv, type ApiEnv } from "@acme/config";

export function loadApiEnv(env: NodeJS.ProcessEnv = process.env): { api: ApiEnv; database: AppDatabaseSettings } {
  const api = parseApiEnv(env);
  const database = parseAppDatabaseEnv(env, api.profile);
  return { api, database };
}
