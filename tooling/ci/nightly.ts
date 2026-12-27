import { z } from "zod";
import scheduleConfig from "./nightly-schedule.json" with { type: "json" };

const nightlyRunSchema = z.object({
  id: z.number().int(),
  head_sha: z.string(),
  event: z.string(),
  status: z.string(),
  conclusion: z.string().nullable(),
});

export type NightlyRun = z.infer<typeof nightlyRunSchema>;

export const workflowRunsSchema = z.object({ workflow_runs: z.array(nightlyRunSchema) });

const nightlyEvents = new Set(["schedule", "workflow_dispatch"]);

/** When the nightly starts: a wall-clock time in an IANA zone, so a daylight-saving change cannot move its day. */
export const nightlyScheduleSchema = z
  .object({
    // An IANA Area/Location name, never a fixed offset. `Intl.DateTimeFormat` rejects an unknown one.
    timeZone: z.string().regex(/^[A-Z][A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)+$/u),
    localTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/u),
  })
  .strict();

export type NightlySchedule = z.infer<typeof nightlyScheduleSchema>;

export const nightlySchedule: NightlySchedule = nightlyScheduleSchema.parse(scheduleConfig);

/** The calendar date and minute of the day that `instant` shows on a clock in `timeZone`. */
export function wallClock(instant: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((entry) => entry.type === type)?.value);
  return {
    date: Date.UTC(part("year"), part("month") - 1, part("day")),
    minute: part("hour") * 60 + part("minute"),
  };
}

/** The nightly a clock reading belongs to: the local day on which the most recent scheduled start fell. */
function nightlySlot(now: Date, { timeZone, localTime }: NightlySchedule) {
  const [hour = 0, minute = 0] = localTime.split(":").map(Number);
  const clock = wallClock(now, timeZone);
  const day = clock.minute < hour * 60 + minute ? clock.date - 86_400_000 : clock.date;
  return `${new Date(day).toISOString().slice(0, 10)} ${localTime} ${timeZone}`;
}

type NightlyInput = {
  event: string;
  revision: string;
  currentRunId: number;
  runs: readonly NightlyRun[];
  now: Date;
  schedule?: NightlySchedule;
};

export function nightlyDecision({
  event,
  revision,
  currentRunId,
  runs,
  now,
  schedule = nightlySchedule,
}: NightlyInput) {
  if (event === "workflow_dispatch") {
    return { run: true, report: `Manual nightly for ${revision} runs regardless of earlier results.` };
  }
  const earlier = runs
    .filter((run) => run.id !== currentRunId && run.head_sha === revision && nightlyEvents.has(run.event))
    .sort((left, right) => left.id - right.id);
  const slot = nightlySlot(now, schedule);
  const passed = earlier.findLast((run) => run.status === "completed" && run.conclusion === "success");
  if (passed !== undefined) {
    return { run: false, report: `Nightly for ${slot} skipped: run ${passed.id} already passed for ${revision}.` };
  }
  const attempts = earlier.map(
    (run) => `- run ${run.id}: ${run.status === "completed" ? run.conclusion : run.status}`,
  );
  return {
    run: true,
    report: [`Nightly for ${slot} runs: no earlier nightly passed for ${revision}.`, ...attempts].join("\n"),
  };
}
