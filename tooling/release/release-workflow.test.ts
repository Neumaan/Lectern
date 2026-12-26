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

test("the gate runs from stage before smoke, and neither job deploys", () => {
  expect(Object.keys(jobs)).toEqual(["gate", "smoke"]);
  const { gate = "", smoke = "" } = jobs;
  expect(gate).toContain("    if: github.ref == 'refs/heads/stage'\n");
  expect(gate).toContain("    permissions:\n      checks: read\n      contents: read\n");
  expect(gate).toContain("run: node tooling/release/cli.ts gate\n");
  expect(gate).toContain("RELEASE_CANDIDATE: ${{ inputs.candidate }}\n");
  expect(gate).toContain("RELEASE_BRANCH: stage\n");
  expect(gate).toContain('MIGRATION_RESULT: "not-run"\n');
  expect(smoke).toContain("    needs: gate\n");
  expect(smoke).toContain("    permissions:\n      contents: read\n");
  expect(smoke).toContain("run: node tooling/release/cli.ts smoke\n");
  for (const [name, block] of Object.entries(jobs)) {
    expect(block, name).toContain("    runs-on: ubuntu-latest\n");
    expect(block, name).toMatch(/^ {4}timeout-minutes: \d+$/mu);
    expect(block, name).toContain("persist-credentials: false");
    expect(block, name).not.toMatch(/wrangler|render|deploy:/iu);
    expect(block, name).not.toMatch(/run: .*\$\{\{/u);
  }
});

test("both jobs name the guest host with the glossary term", () => {
  for (const [name, block] of Object.entries(jobs)) {
    expect(block, name).toContain("RELEASE_GUEST_ORIGIN: ${{ vars.RELEASE_GUEST_ORIGIN }}\n");
    expect(block, name).not.toMatch(/share/iu);
  }
});

test("rollback can read the predecessor and the smoke report from job outputs", () => {
  const { gate = "", smoke = "" } = jobs;
  expect(gate).toContain("      predecessor: ${{ steps.gate.outputs.predecessor }}\n");
  expect(smoke).toContain(
    "    outputs:\n      qualified: ${{ steps.smoke.outputs.qualified }}\n      report: ${{ steps.smoke.outputs.report }}\n",
  );
  expect(smoke).toContain("      - id: smoke\n        run: node tooling/release/cli.ts smoke\n");
});
