import { z } from "zod";
import type { EnvRecord } from "./deployment-settings.ts";
import { httpOriginSchema } from "./settings.ts";

const loopbackHosts = new Set(["127.0.0.1", "localhost", "[::1]"]);
const boundedInteger = (max: number) => z.coerce.number().int().min(1).max(max);

const keepAwakeEnvSchema = z.object({
  KEEP_AWAKE_TARGET_ORIGIN: httpOriginSchema.refine((origin) => {
    const url = new URL(origin);
    return url.protocol === "https:" || loopbackHosts.has(url.hostname);
  }),
  KEEP_AWAKE_TIMEOUT_MS: boundedInteger(30_000),
  RENDER_MONTHLY_INSTANCE_HOURS: boundedInteger(10_000),
  RENDER_IDLE_SUSPEND_MINUTES: boundedInteger(1_440),
});

export type KeepAwakeEnv = {
  /** The API origin. It is HTTPS unless it is a loopback host, and carries no path, query or credentials. */
  targetOrigin: string;
  timeoutMs: number;
  /** The Render workspace allowance the API draws on, and how long Render waits before suspending it. */
  renderBudget: { monthlyInstanceHours: number; idleSuspendMinutes: number };
};

/** Reads the keep-awake Worker's bindings. A refusal names the fields, never their values. */
export function parseKeepAwakeEnv(env: EnvRecord): KeepAwakeEnv {
  const parsed = keepAwakeEnvSchema.safeParse(env);
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.join(".")))];
    throw new Error(`Invalid keep-awake configuration. Fields: ${fields.join(", ")}.`);
  }
  return {
    targetOrigin: parsed.data.KEEP_AWAKE_TARGET_ORIGIN,
    timeoutMs: parsed.data.KEEP_AWAKE_TIMEOUT_MS,
    renderBudget: {
      monthlyInstanceHours: parsed.data.RENDER_MONTHLY_INSTANCE_HOURS,
      idleSuspendMinutes: parsed.data.RENDER_IDLE_SUSPEND_MINUTES,
    },
  };
}
