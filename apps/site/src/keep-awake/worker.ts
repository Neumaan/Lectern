import { parseKeepAwakeEnv, type EnvRecord } from "@acme/config";
import { safeFetch, type HttpError } from "@acme/http";
import { assessRenderBudget, cronIntervalMinutes } from "./render-budget.ts";

/** The API's process-only liveness probe. The keep-awake Worker never calls readiness. */
export const livenessPath = "/healthz";

type ScheduledRun = { cron: string; scheduledTime: number };

function describeFailure(error: HttpError) {
  const status = "status" in error && error.status !== undefined ? ` ${Math.floor(error.status / 100)}xx` : "";
  return `${error.code.toLowerCase()}${status}`;
}

/**
 * Builds the keep-awake Cron Trigger handler. A failed run throws an error whose message names only
 * the failure category, the status class and the duration, so the run's log never carries the target,
 * request headers or the response body.
 */
export function createKeepAwakeWorker({ now }: { now: () => number }) {
  return {
    async scheduled(run: ScheduledRun, env: EnvRecord): Promise<void> {
      const config = parseKeepAwakeEnv(env);
      const intervalMinutes = cronIntervalMinutes(run.cron);
      const budget = assessRenderBudget(intervalMinutes, config.renderBudget);
      const startedAt = now();
      const result = await safeFetch(`${config.targetOrigin}${livenessPath}`, {
        raw: true,
        deadlineMs: config.deadlineMs,
        maxAttempts: config.maxAttempts,
      });
      if (result.isErr()) {
        throw new Error(`Keep-awake ping failed: ${describeFailure(result.error)} after ${now() - startedAt} ms.`);
      }
      if (!budget.fits) {
        throw new Error(
          `Keep-awake schedule does not fit the Render budget: every ${intervalMinutes} min against a ` +
            `${config.renderBudget.idleSuspendMinutes} min idle suspension, ${budget.monthlyHours} of ${budget.budgetHours} hours.`,
        );
      }
    },
  };
}

export default createKeepAwakeWorker({ now: Date.now });
