import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

const folder = new URL("../../.github/workflows/", import.meta.url);
const workflows = readdirSync(folder).map((name) => readFileSync(new URL(name, folder), "utf8"));
const pullRequest = readFileSync(new URL("complexity.yml", folder), "utf8");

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
  expect(Object.keys(all)).toEqual(["promotion", "source", "tests", "browser", "required"]);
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
  expect(required).toContain("    needs: [promotion, source, tests, browser]\n");
  expect(required).toContain("    if: ${{ always() }}\n");
  expect(required).toContain("NEEDS_JSON: ${{ toJSON(needs) }}");
  expect(required).toContain("run: node tooling/ci/pr-checks.ts verdict\n");
});
