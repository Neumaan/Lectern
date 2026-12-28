import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const workflow = readFileSync(new URL("../../.github/workflows/release.yml", import.meta.url), "utf8");
const [header = "", body = ""] = workflow.split("\njobs:\n");
const jobs = Object.fromEntries(
  body.split(/^(?= {2}[a-z][a-z-]*:\n)/mu).map((block) => [/^ {2}([a-z][a-z-]*):/u.exec(block)?.[1] ?? "", block]),
);

test("a release starts only when an operator dispatches it with a candidate", () => {
  expect(header).toMatch(/^on:\n {2}workflow_dispatch:\n {4}inputs:\n {6}candidate:\n/mu);
  expect(header).not.toMatch(/^ {2}(?:push|pull_request|pull_request_target|schedule|workflow_run):/mu);
  expect(header).toContain("concurrency:\n  group: staging-release\n  cancel-in-progress: false\n");
  expect(header).toMatch(/^permissions: \{\}$/mu);
});

test("admission restricts staging to an exact candidate, then orders migrations and deployment before recovery", () => {
  expect(Object.keys(jobs)).toEqual(["gate", "release"]);
  const { gate = "", release = "" } = jobs;
  expect(gate).toContain("    if: github.ref == 'refs/heads/stage'\n");
  expect(gate).toContain("    permissions:\n      checks: read\n      contents: read\n");
  expect(gate).toContain("run: node tooling/release/cli.ts gate\n");
  expect(header).toContain("RELEASE_CANDIDATE: ${{ inputs.candidate }}\n");
  expect(header).toContain("RELEASE_BRANCH: stage\n");
  expect(gate).toContain('MIGRATION_RESULT: "not-run"\n');
  expect(gate).not.toContain("secrets.");
  expect(release).toContain("    needs: gate\n");
  expect(release).toContain("    if: needs.gate.outputs.verdict == 'ready-to-migrate'\n");
  expect(release).toContain("    environment: staging\n");
  expect(release).toContain("ref: ${{ inputs.candidate }}\n");
  expect(
    release.match(
      /(?:snapshot|migrate \||verify release admission after migrations|rollback-operator\.ts render|staging:deploy-workers|rollback-operator\.ts recover)/giu,
    ),
  ).toEqual([
    "Snapshot",
    "snapshot",
    "migrate |",
    "Verify release admission after migrations",
    "rollback-operator.ts render",
    "staging:deploy-workers",
    "snapshot",
    "snapshot",
    "snapshot",
    "rollback-operator.ts recover",
  ]);
  for (const [name, block] of Object.entries(jobs)) {
    expect(block, name).toContain("    runs-on: ubuntu-latest\n");
    expect(block, name).toMatch(/^ {4}timeout-minutes: \d+$/mu);
    expect(block, name).toContain("persist-credentials: false");
    expect(block, name).not.toMatch(/run: .*\$\{\{/u);
  }
});

test("the release uses the guest origin and passes the same address to the site build", () => {
  expect(header).toContain("RELEASE_GUEST_ORIGIN: ${{ vars.RELEASE_GUEST_ORIGIN }}\n");
  expect(jobs["release"]).toContain("PUBLIC_SHARE_ORIGIN: ${{ vars.RELEASE_GUEST_ORIGIN }}\n");
});

test("rollback receives the predecessor and retains sanitized evidence even on failure", () => {
  const { gate = "", release = "" } = jobs;
  expect(gate).toContain("      predecessor: ${{ steps.gate.outputs.predecessor }}\n");
  expect(release).toContain("RELEASE_PREDECESSOR: ${{ needs.gate.outputs.predecessor }}");
  expect(release).toContain("MIGRATION_RESULT: ${{ steps.migrations.outcome }}");
  expect(release).toContain("name: Keep sanitized staging evidence\n        if: always()");
  expect(release).toContain("path: ${{ runner.temp }}/release-evidence");
});
