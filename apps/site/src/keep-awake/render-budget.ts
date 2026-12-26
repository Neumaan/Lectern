import type { KeepAwakeEnv } from "@acme/config";

type RenderBudgetPolicy = KeepAwakeEnv["renderBudget"];

export type RenderBudget = {
  keepsAwake: boolean;
  monthlyHours: number;
  budgetHours: number;
  headroomHours: number;
  fits: boolean;
};

const longestMonthHours = 31 * 24;
const everyMinutes = /^\*\/([1-9]\d?) \* \* \* \*$/u;

/** The longest gap between runs of an every-N-minutes Cron Trigger. Other schedules are refused. */
export function cronIntervalMinutes(cron: string): number {
  const minutes = Number(everyMinutes.exec(cron)?.[1]);
  if (!Number.isInteger(minutes) || minutes >= 60) throw new Error("Unsupported keep-awake schedule.");
  return minutes;
}

/**
 * Whether pinging the API every `intervalMinutes` keeps it awake and fits the workspace allowance.
 * Only the API counts against the allowance. A kept-awake API runs every hour of the longest month.
 */
export function assessRenderBudget(intervalMinutes: number, policy: RenderBudgetPolicy): RenderBudget {
  const keepsAwake = intervalMinutes < policy.idleSuspendMinutes;
  const headroomHours = policy.monthlyInstanceHours - longestMonthHours;
  return {
    keepsAwake,
    monthlyHours: longestMonthHours,
    budgetHours: policy.monthlyInstanceHours,
    headroomHours,
    fits: keepsAwake && headroomHours >= 0,
  };
}
