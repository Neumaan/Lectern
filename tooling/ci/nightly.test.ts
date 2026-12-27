import { expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { nightlyDecision, nightlySchedule, nightlyScheduleSchema, wallClock, type NightlyRun } from "./nightly.ts";

const revision = "97f01e2a5c3d4b6e8f9012345678901234567890";
const older = "1111111111111111111111111111111111111111";
const now = new Date("2026-12-25T20:30:00Z");
const current = 900;

const unfinished = new Set(["in_progress", "queued"]);
function run(id: number, head_sha: string, state: string, event = "schedule") {
  const [status, conclusion] = unfinished.has(state) ? [state, null] : ["completed", state];
  return { id, head_sha, status, conclusion, event } satisfies NightlyRun;
}
const decide = (runs: NightlyRun[], event = "schedule") =>
  nightlyDecision({ event, revision, currentRunId: current, runs, now });

test("a scheduled nightly skips a revision that already passed a nightly", () => {
  expect(decide([run(current, revision, "in_progress"), run(812, revision, "success")])).toEqual({
    run: false,
    report: `Nightly for 2026-12-26 02:00 Asia/Kolkata skipped: run 812 already passed for ${revision}.`,
  });
  const manualPass = [run(812, revision, "success", "workflow_dispatch")];
  expect(decide(manualPass).run).toBe(false);
});

test("failed, cancelled and incomplete attempts on the revision are retried", () => {
  const attempts = [
    run(current, revision, "in_progress"),
    run(801, revision, "failure"),
    run(802, revision, "cancelled"),
    run(803, revision, "timed_out"),
    run(804, revision, "startup_failure"),
    run(805, revision, "in_progress"),
    run(806, revision, "queued"),
  ];
  expect(decide(attempts)).toEqual({
    run: true,
    report: [
      `Nightly for 2026-12-26 02:00 Asia/Kolkata runs: no earlier nightly passed for ${revision}.`,
      "- run 801: failure",
      "- run 802: cancelled",
      "- run 803: timed_out",
      "- run 804: startup_failure",
      "- run 805: in_progress",
      "- run 806: queued",
    ].join("\n"),
  });
});

test("a changed revision runs even when an older revision passed", () => {
  expect(decide([run(812, older, "success")])).toEqual({
    run: true,
    report: `Nightly for 2026-12-26 02:00 Asia/Kolkata runs: no earlier nightly passed for ${revision}.`,
  });
  expect(decide([run(current, revision, "success")]).run).toBe(true);
  expect(decide([run(812, revision, "success", "pull_request")]).run).toBe(true);
});

test("a manual request overrides skipping", () => {
  expect(decide([run(812, revision, "success")], "workflow_dispatch")).toEqual({
    run: true,
    report: `Manual nightly for ${revision} runs regardless of earlier results.`,
  });
});

test("the report names the Asia/Kolkata nightly the injected clock falls in, switching days at 02:00", () => {
  const at = (iso: string) =>
    nightlyDecision({ event: "schedule", revision, currentRunId: current, runs: [], now: new Date(iso) }).report;
  expect(at("2026-12-25T20:29:59Z")).toContain("Nightly for 2026-12-25 02:00 Asia/Kolkata");
  expect(at("2026-12-25T20:30:00Z")).toContain("Nightly for 2026-12-26 02:00 Asia/Kolkata");
  expect(at("2026-12-25T21:45:00Z")).toContain("Nightly for 2026-12-26 02:00 Asia/Kolkata");
  expect(at("2026-12-31T20:29:59Z")).toContain("Nightly for 2026-12-31 02:00 Asia/Kolkata");
  expect(at("2026-12-31T20:30:00Z")).toContain("Nightly for 2027-01-01 02:00 Asia/Kolkata");
});

test("reads the zone's own clock, so a daylight-saving change does not move the nightly's day", () => {
  const schedule = nightlyScheduleSchema.parse({ timeZone: "America/New_York", localTime: "03:00" });
  const at = (iso: string) =>
    nightlyDecision({ event: "schedule", revision, currentRunId: current, runs: [], now: new Date(iso), schedule })
      .report;
  // Winter: UTC-5. 08:00Z is 03:00 EST.
  expect(at("2026-01-10T07:59:59Z")).toContain("Nightly for 2026-01-09 03:00 America/New_York");
  expect(at("2026-01-10T08:00:00Z")).toContain("Nightly for 2026-01-10 03:00 America/New_York");
  // Clocks go forward on 2026-03-08: 07:00Z is 03:00 EDT, where a fixed UTC-5 offset still reads 02:00.
  expect(at("2026-03-08T06:59:59Z")).toContain("Nightly for 2026-03-07 03:00 America/New_York");
  expect(at("2026-03-08T07:00:00Z")).toContain("Nightly for 2026-03-08 03:00 America/New_York");
});

test("takes an IANA zone from the CI config and refuses fixed offsets and unknown zones", () => {
  expect(nightlySchedule).toEqual({ timeZone: "Asia/Kolkata", localTime: "02:00" });
  for (const timeZone of ["+05:30", "UTC+5:30", "IST", "asia/kolkata"]) {
    expect(nightlyScheduleSchema.safeParse({ timeZone, localTime: "02:00" }).success, timeZone).toBe(false);
  }
  expect(nightlyScheduleSchema.safeParse({ timeZone: "Asia/Kolkata", localTime: "24:00" }).success).toBe(false);
  expect(() => wallClock(now, "Asia/Atlantis")).toThrow(RangeError);
});

test("the nightly workflow's UTC cron starts at the configured local time in every month", () => {
  const workflow = readFileSync(new URL("../../.github/workflows/nightly.yml", import.meta.url), "utf8");
  const [, minute = "", hour = ""] = /cron: "(\d+) (\d+) \* \* \*"/u.exec(workflow) ?? [];
  const [localHour = 0, localMinute = 0] = nightlySchedule.localTime.split(":").map(Number);
  // A fixed UTC cron cannot follow daylight saving, so a zone whose offset changes fails in some month.
  for (let month = 0; month < 12; month += 1) {
    const firing = new Date(Date.UTC(2026, month, 15, Number(hour), Number(minute)));
    expect(wallClock(firing, nightlySchedule.timeZone).minute, firing.toISOString()).toBe(
      localHour * 60 + localMinute,
    );
  }
});
