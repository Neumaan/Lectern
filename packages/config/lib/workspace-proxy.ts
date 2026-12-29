import { z } from "zod";
import type { EnvRecord } from "./deployment-settings.ts";

/** The variable both the API and the workspace server read, so that they hold the same secret. */
const variable = "WORKSPACE_PROXY_SECRET";
const secretSchema = z
  .string()
  .regex(/^[\x21-\x7E]{32,256}$/u)
  .optional();

/**
 * The secret that proves a forwarded client address came from the workspace server. Without it the API counts
 * session requests against the address that connected to it.
 */
export function parseWorkspaceProxySecretEnv(env: EnvRecord): string | undefined {
  const parsed = secretSchema.safeParse(env[variable]);
  if (!parsed.success) {
    throw new Error(`Invalid ${variable}. Supply 32 to 256 printable characters without spaces.`);
  }
  return parsed.data;
}
