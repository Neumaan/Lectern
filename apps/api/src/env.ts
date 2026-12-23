import { parseAppDatabaseEnv, type AppDatabaseSettings } from "@acme/db";
import { httpOriginSchema, parseApiEnv, type ApiEnv } from "@acme/config";
import { z } from "zod";
import { isAbsolute } from "node:path";

export function loadPublicSettingsEnv(env: NodeJS.ProcessEnv) {
  return z
    .object({
      PUBLIC_SETTINGS_COPY_FILE: z.string().refine(isAbsolute).optional(),
      PUBLIC_SITE_ORIGIN: httpOriginSchema.optional(),
    })
    .parse(env);
}

export function loadApiEnv(env: NodeJS.ProcessEnv = process.env): { api: ApiEnv; database: AppDatabaseSettings } {
  const api = parseApiEnv(env);
  const database = parseAppDatabaseEnv(env, api.profile);
  return { api, database };
}
