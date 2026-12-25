import { expect, test } from "vitest";
import { nightlyDecision, type NightlyRun } from "./nightly.ts";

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

test("the report names the Asia/Kolkata nightly the clock falls in", () => {
  const at = (iso: string) =>
    nightlyDecision({ event: "schedule", revision, currentRunId: current, runs: [], now: new Date(iso) }).report;
  expect(at("2026-12-25T20:29:59Z")).toContain("Nightly for 2026-12-25 02:00 Asia/Kolkata");
  expect(at("2026-12-25T21:45:00Z")).toContain("Nightly for 2026-12-26 02:00 Asia/Kolkata");
  expect(at("2026-12-31T20:30:00Z")).toContain("Nightly for 2027-01-01 02:00 Asia/Kolkata");
});
