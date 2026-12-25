import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

const folder = new URL("../../.github/workflows/", import.meta.url);
const workflows = readdirSync(folder).map((name) => readFileSync(new URL(name, folder), "utf8"));
const pullRequest = readFileSync(new URL("complexity.yml", folder), "utf8");
const nightly = readFileSync(new URL("nightly.yml", folder), "utf8");

function jobs(workflow: string) {
  const body = workflow.slice(workflow.indexOf("\njobs:\n") + "\njobs:\n".length);
  return Object.fromEntries(
    body
      .split(/^(?= {2}[a-z][a-z-]*:\n)/mu)
      .map((block) => [/^ {2}([a-z][a-z-]*):/u.exec(block)?.[1] ?? "", block] as const),
  );
}

const checkout = "uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1";

test("no workflow can read repository secrets or a deployment environment", () => {
  for (const workflow of workflows) {
    expect(workflow).not.toMatch(/\bsecrets\./u);
    expect(workflow).not.toMatch(/^\s+environment:/mu);
  }
  expect(pullRequest).toMatch(/^permissions: \{\}$/mu);
});

test("every pull request job runs on Linux and checks the exact head revision offline", () => {
  const all = jobs(pullRequest);
  expect(Object.keys(all)).toEqual(["promotion", "source", "tests", "browser", "compatibility", "required"]);
  for (const [name, block] of Object.entries(all)) {
    expect(block, name).toContain("    runs-on: ubuntu-latest\n");
    expect(block, name).toMatch(/^ {4}timeout-minutes: \d+$/mu);
    if (name === "promotion") continue;
    expect(block, name).toContain(
      `${checkout}\n        with:\n          ref: \${{ github.event.pull_request.head.sha }}\n`,
    );
    expect(block, name).toContain("persist-credentials: false");
    expect(block, name).toContain("run: node tooling/ci/pr-checks.ts revision\n");
    expect(block, name).toContain("run: node tooling/ci/pr-checks.ts offline\n");
  }
});

test("the pull request matrix runs data tests, a built browser smoke and one required verdict", () => {
  const { tests, browser, required } = jobs(pullRequest);
  expect(tests).toContain("run: pnpm test:quality\n");
  expect(browser).toContain("    env:\n      APP_ENVIRONMENT: ci\n");
  expect(browser).toContain("run: pnpm exec playwright install --with-deps chromium\n");
  expect(browser).toContain("run: pnpm test:e2e\n");
  expect(required).toContain("    name: Required checks\n");
  expect(required).toContain("    needs: [promotion, source, tests, browser, compatibility]\n");
  expect(required).toContain("    if: ${{ always() }}\n");
  expect(required).toContain("NEEDS_JSON: ${{ toJSON(needs) }}");
  expect(required).toContain("run: node tooling/ci/pr-checks.ts verdict\n");
});

const postgresSteps = [
  "run: pnpm db:up --wait\n",
  "run: pnpm db:squawk\n",
  "run: pnpm db:verify:pg\n",
  "      APP_PROFILE: local\n",
];

test("the compatibility job runs Postgres 18 only for selected changes", () => {
  const { compatibility } = jobs(pullRequest);
  expect(compatibility).toContain("    name: Compatibility checks\n");
  expect(compatibility).toContain("          fetch-depth: 0\n");
  expect(compatibility).toContain(
    [
      "      - id: select",
      "        run: node tooling/ci/pr-checks.ts select",
      "        env:",
      "          BASE_SHA: ${{ github.event.pull_request.base.sha }}",
      "          HEAD_SHA: ${{ github.event.pull_request.head.sha }}",
    ].join("\n"),
  );
  for (const step of postgresSteps) expect(compatibility).toContain(step);
  const conditional = compatibility?.match(/if: steps\.select\.outputs\.postgres == 'true'\n/gu) ?? [];
  expect(conditional).toHaveLength(3);
});

test("the nightly runs at 02:00 Asia/Kolkata, on request, and skips only by the plan's decision", () => {
  const cron = /^ {4}- cron: "(\d+) (\d+) \* \* \*"$/mu.exec(nightly);
  const at = new Date(Date.UTC(2026, 11, 25, Number(cron?.[2]), Number(cron?.[1])));
  const kolkata = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", timeStyle: "short" });
  expect(kolkata.format(at)).toBe("02:00");
  expect(nightly).toMatch(/^ {2}workflow_dispatch:$/mu);
  expect(nightly).toMatch(/^permissions: \{\}$/mu);
  expect(nightly).toContain("concurrency:\n  group: nightly-checks\n  cancel-in-progress: false\n");
  const all = jobs(nightly);
  expect(Object.keys(all)).toEqual(["plan", "compatibility", "browser"]);
  for (const [name, block] of Object.entries(all)) {
    expect(block, name).toContain("    runs-on: ubuntu-latest\n");
    expect(block, name).toMatch(/^ {4}timeout-minutes: \d+$/mu);
    expect(block, name).toContain(`${checkout}\n        with:\n          ref: \${{ github.sha }}\n`);
    expect(block, name).toContain("run: node tooling/ci/pr-checks.ts revision\n");
    expect(block, name).toContain("run: node tooling/ci/pr-checks.ts offline\n");
    if (name === "plan") continue;
    expect(block, name).toContain("    needs: plan\n    if: needs.plan.outputs.run == 'true'\n");
  }
  const { plan, compatibility, browser } = all;
  expect(plan).toContain("      actions: read\n");
  expect(plan).toContain("GH_TOKEN: ${{ github.token }}");
  expect(plan).toContain("actions/workflows/nightly.yml/runs?head_sha=${HEAD_SHA}&per_page=100");
  expect(plan).toContain("run: node tooling/ci/pr-checks.ts nightly\n");
  expect(plan).toContain("      run: ${{ steps.decide.outputs.run }}\n");
  for (const step of postgresSteps) expect(compatibility).toContain(step);
  expect(compatibility).toContain("run: pnpm exec vitest run tooling/openapi/baseline.test.ts\n");
  expect(browser).toContain("run: pnpm test:e2e\n");
  expect(browser).toContain("run: pnpm test:ui\n");
});
