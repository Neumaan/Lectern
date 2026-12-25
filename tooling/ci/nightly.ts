import { z } from "zod";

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
const kolkataOffsetMs = 330 * 60_000;
const nightlyHourMs = 2 * 3_600_000;

function nightlySlot(now: Date) {
  const day = new Date(now.getTime() + kolkataOffsetMs - nightlyHourMs).toISOString().slice(0, 10);
  return `${day} 02:00 Asia/Kolkata`;
}

type NightlyInput = {
  event: string;
  revision: string;
  currentRunId: number;
  runs: readonly NightlyRun[];
  now: Date;
};

export function nightlyDecision({ event, revision, currentRunId, runs, now }: NightlyInput) {
  if (event === "workflow_dispatch") {
    return { run: true, report: `Manual nightly for ${revision} runs regardless of earlier results.` };
  }
  const earlier = runs
    .filter((run) => run.id !== currentRunId && run.head_sha === revision && nightlyEvents.has(run.event))
    .sort((left, right) => left.id - right.id);
  const slot = nightlySlot(now);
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
