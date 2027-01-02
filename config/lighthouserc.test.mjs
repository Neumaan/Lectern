import assert from "node:assert/strict";
import { test } from "vitest";
import config from "./lighthouserc.cjs";

const budgets = /** @type {const} */ ([
  ["categories:performance", "minScore", 0.95, "median"],
  ["categories:accessibility", "minScore", 1, "pessimistic"],
  ["categories:best-practices", "minScore", 0.95, "pessimistic"],
  ["largest-contentful-paint", "maxNumericValue", 2500, "median"],
  ["cumulative-layout-shift", "maxNumericValue", 0.1, "median"],
  ["total-blocking-time", "maxNumericValue", 200, "median"],
  ["total-byte-weight", "maxNumericValue", 512000, "median"],
]);
const seoBudget = /** @type {const} */ (["categories:seo", "minScore", 0.95, "pessimistic"]);
const scriptBudget = (/** @type {number} */ kib) =>
  /** @type {const} */ (["resource-summary:script:size", "maxNumericValue", kib * 1024, "median"]);

test("configures deterministic three-sample mobile collection for all routes", () => {
  const { collect, upload } = config.ci;
  assert.equal(collect.numberOfRuns, 3);
  assert.equal(upload.target, "filesystem");
  assert.equal(upload.outputDir, "reports/ui/lighthouse");
  assert.equal(collect.settings.formFactor, "mobile");
  assert.deepEqual(collect.settings.screenEmulation, {
    mobile: true,
    width: 360,
    height: 800,
    deviceScaleFactor: 2,
    disabled: false,
  });
  assert.equal(collect.settings.throttlingMethod, "simulate");
  assert.deepEqual(collect.settings.throttling, { rttMs: 150, throughputKbps: 1638.4, cpuSlowdownMultiplier: 4 });
  assert.equal(collect.puppeteerScript, "tests/playwright/lighthouse-workspace.ts");
  assert.deepEqual(collect.puppeteerLaunchOptions.args, ["--lang=en-US", "--no-sandbox"]);
  assert.equal(collect.settings.disableStorageReset, true);
  assert.equal(collect.settings.locale, "en-US");
  assert.deepEqual(
    collect.url.map((value) => new URL(value).pathname),
    ["/", "/help", "/app", "/help/sign-in"],
  );
});

test("enforces route-specific performance, accessibility and SEO budgets", () => {
  const { collect, assert: gate } = config.ci;
  assert.deepEqual(
    gate.assertMatrix.map(({ matchingUrlPattern }) => matchingUrlPattern),
    [
      "^http://site\\.workspace\\.localhost:4321/$",
      "^http://site\\.workspace\\.localhost:4321/help/?$",
      "^http://workspace\\.localhost:5173/app/?$",
      "^http://site\\.workspace\\.localhost:4321/help/sign-in/?$",
    ],
  );
  for (const url of collect.url) {
    const matches = gate.assertMatrix.filter(({ matchingUrlPattern }) =>
      new RegExp(matchingUrlPattern, "u").test(url),
    );
    assert.equal(matches.length, 1, url);
    const routeBudgets = url.endsWith("/app")
      ? [...budgets, scriptBudget(250)]
      : [...budgets, scriptBudget(100), seoBudget];
    const assertions = Object.fromEntries(
      routeBudgets.map(([audit, limit, value, aggregationMethod]) => [
        audit,
        ["error", { [limit]: value, aggregationMethod }],
      ]),
    );
    assert.deepEqual(matches[0]?.assertions, assertions, url);
  }
});
