import { invalidEnvironmentMessage, resolveProfile, type EnvRecord } from "./deployment-settings.ts";
import { limitsFor, type ConsumerLimits } from "./limit-consumers.ts";
import { parseLimitsEnv } from "./limits.ts";
import { parseKeepAwakeBudget, readEndpoint, type ProvidersConfig } from "./providers.ts";

const targetName = "KEEP_AWAKE_TARGET_ORIGIN";

export type KeepAwakeEnv = ProvidersConfig["keepAwake"] & {
  /** The API origin, HTTPS in hosted environments, with no path, query or credentials. */
  targetOrigin: string;
  renderBudget: ConsumerLimits["renderBudget"];
};

/**
 * Reads the keep-awake Worker's bindings. The ping budget comes from the `keepAwake` provider entry
 * and the Render budget from `limits.json`, each within its reviewed bounds. `APP_ENVIRONMENT` is
 * required, so a hosted Worker can never fall back to accepting a plain HTTP target. A refusal names
 * the setting, never its value.
 */
export function parseKeepAwakeEnv(env: EnvRecord): KeepAwakeEnv {
  if (env["APP_ENVIRONMENT"] === undefined) throw new Error(invalidEnvironmentMessage);
  resolveProfile(env);
  const targetOrigin = readEndpoint(env, targetName);
  if (new URL(targetOrigin).pathname !== "/")
    throw new Error(`Invalid ${targetName}. Supply an origin without a path.`);
  return {
    targetOrigin,
    ...parseKeepAwakeBudget(env),
    renderBudget: limitsFor("renderBudget", parseLimitsEnv(env)),
  };
}
