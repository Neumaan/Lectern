import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

const folder = new URL("../../.github/workflows/", import.meta.url);
const offlineWorkflows = readdirSync(folder)
  .filter((name) => name !== "release.yml")
  .map((name) => readFileSync(new URL(name, folder), "utf8"));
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

test("the ordinary CI workflows run without repository secrets or deployment environments", () => {
  for (const workflow of offlineWorkflows) {
    expect(workflow).not.toMatch(/\bsecrets\./u);
    expect(workflow).not.toMatch(/^\s+environment:/mu);
  }
  expect(pullRequest).toMatch(/^permissions: \{\}$/mu);
});

test("a pull request runs the checks whatever branch it targets, so stacked ones are covered", () => {
  expect(pullRequest).toMatch(/^on: pull_request$/mu);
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
  expect(browser).toContain("run: pnpm --filter @acme/ui storybook:test\n");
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

const schemathesisSteps = [
  '          python3 -m venv "$RUNNER_TEMP/schemathesis"\n',
  [
    '          "$RUNNER_TEMP/schemathesis/bin/pip" install --disable-pip-version-check --no-input --timeout 60 \\',
    "            --require-hashes --only-binary :all: -r tooling/openapi/schemathesis/requirements.txt\n",
  ].join("\n"),
  "          node tooling/openapi/generate-openapi.ts\n",
  "          pnpm --filter @acme/api build\n",
  '          nohup node apps/api/dist/index.mjs > "$RUNNER_TEMP/api.log" 2>&1 &\n',
  "          timeout 60 bash -c 'until curl --silent --fail --max-time 2 http://127.0.0.1:3000/healthz > /dev/null; do sleep 1; done'\n",
  [
    '          "$RUNNER_TEMP/schemathesis/bin/schemathesis" run packages/api-contract/dist/openapi-internal.json',
    "          --url http://127.0.0.1:3000",
    "          --exclude-path-regex '^/internal/'",
    "          --max-examples 50",
    "          --request-timeout 5",
    "          --generation-deterministic\n",
  ].join("\n"),
];

function expectSchemathesis(job: string | undefined) {
  for (const step of schemathesisSteps) expect(job).toContain(step);
  expect(job).toMatch(/Run Schemathesis against the disposable API\n(?: {8}if: .+\n)? {8}timeout-minutes: 10\n/u);
  expect(job).toContain('          APP_PROFILE: local\n          HOST: 127.0.0.1\n          PORT: "3000"\n');
  expect(job?.match(/pip" install /gu)).toHaveLength(1);
  expect(job).not.toMatch(/\b(?:uvx?|pipx)\b|schemathesis==/u);
  expect(job).not.toMatch(/--exclude-checks|unsupported_method/u);
}

test("API changes run hash-locked Schemathesis against a disposable local API", () => {
  const { compatibility } = jobs(pullRequest);
  expectSchemathesis(compatibility);
  expect(compatibility).toContain(
    "- name: Check for OpenAPI breaking changes\n        if: steps.select.outputs.api == 'true'\n",
  );
  expect(compatibility?.match(/ {8}if: steps\.select\.outputs\.api == 'true'\n/gu)).toHaveLength(5);
  const nightlyContract = jobs(nightly)["compatibility"];
  expectSchemathesis(nightlyContract);
  expect(nightlyContract).not.toMatch(/^ {8}if: /mu);
});

const setupPython = "- uses: actions/setup-python@6d4fd22b20465ccc0f7354476588e8df7c9ca0e0 # v7.1.0\n";
const lockInstall = "-r tooling/openapi/schemathesis/requirements.txt\n";

test("every job that installs the Schemathesis lock first sets up Python 3.12", () => {
  const installing = readdirSync(folder).flatMap((file) =>
    Object.entries(jobs(readFileSync(new URL(file, folder), "utf8")))
      .filter(([, block]) => block.includes(lockInstall))
      .map(([name, block]) => [`${file} ${name}`, block] as const),
  );
  expect(installing.map(([name]) => name)).toEqual(["complexity.yml compatibility", "nightly.yml compatibility"]);
  for (const [name, block] of installing) {
    const setup = block.indexOf(setupPython);
    expect(setup, name).toBeGreaterThan(-1);
    expect(block.indexOf(setupPython, setup + 1), name).toBe(-1);
    expect(block.slice(setup + setupPython.length), name).toMatch(
      /^(?: {8}if: steps\.select\.outputs\.api == 'true'\n)? {8}with:\n {10}python-version: "3\.12"\n {6}- /u,
    );
    expect(setup, name).toBeLessThan(block.indexOf('python3 -m venv "$RUNNER_TEMP/schemathesis"'));
  }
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

test("Dependabot holds @swc/core at the pinned release that loads on Windows", () => {
  const dependabot = readFileSync(new URL("../dependabot.yml", folder), "utf8");
  const pinned = /"@swc\/core": "(\d+\.\d+\.\d+)"/u.exec(
    readFileSync(new URL("../../package.json", folder), "utf8"),
  );
  expect(pinned?.[1]).toBe("1.16.2");
  const npm = dependabot.slice(dependabot.indexOf("  - package-ecosystem: npm\n"));
  expect(npm).toContain('    ignore:\n      - dependency-name: "@swc/core"\n        versions: [">1.16.2"]\n');
  expect(npm).toMatch(/swc#12442/u);
  expect(npm).toContain("docs/archive/research/stack-audit.md");
});
