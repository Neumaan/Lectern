import { expect, test } from "vitest";
import { assessRenderBudget, cronIntervalMinutes } from "./render-budget.ts";

const freeWorkspace = { monthlyInstanceHours: 750, idleSuspendMinutes: 15 };

test("a five-minute ping keeps the API awake for a 31-day month within 750 instance hours", () => {
  expect(assessRenderBudget(5, freeWorkspace)).toEqual({
    keepsAwake: true,
    monthlyHours: 744,
    budgetHours: 750,
    headroomHours: 6,
    fits: true,
  });
});

test("a budget below one awake month does not fit", () => {
  expect(assessRenderBudget(5, { monthlyInstanceHours: 700, idleSuspendMinutes: 15 })).toEqual({
    keepsAwake: true,
    monthlyHours: 744,
    budgetHours: 700,
    headroomHours: -44,
    fits: false,
  });
});

test("an interval as long as the idle suspension lets the API sleep, so the ping does not fit", () => {
  expect(assessRenderBudget(15, freeWorkspace)).toMatchObject({ keepsAwake: false, fits: false });
  expect(assessRenderBudget(14, freeWorkspace)).toMatchObject({ keepsAwake: true, fits: true });
});

test("reads the interval from an every-N-minutes cron schedule", () => {
  expect(cronIntervalMinutes("*/5 * * * *")).toBe(5);
  expect(cronIntervalMinutes("*/30 * * * *")).toBe(30);
});

test("refuses schedules whose longest gap is not a fixed minute step", () => {
  for (const cron of ["0 * * * *", "*/5 9-17 * * *", "*/0 * * * *", "*/60 * * * *", "5 * * * * *", ""]) {
    expect(() => cronIntervalMinutes(cron)).toThrow("Unsupported keep-awake schedule");
  }
});
