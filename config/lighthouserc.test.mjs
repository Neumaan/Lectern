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
]);
const seoBudget = /** @type {const} */ (["categories:seo", "minScore", 0.95, "pessimistic"]);

test("every baseline route has a three-sample Lighthouse gate", () => {
  const { collect, assert: gate, upload } = config.ci;
  assert.equal(collect.numberOfRuns, 3);
  assert.equal(upload.target, "filesystem");
  assert.equal(collect.settings.throttlingMethod, "simulate");
  assert.deepEqual(collect.settings.throttling, { rttMs: 150, throughputKbps: 1638.4, cpuSlowdownMultiplier: 4 });
  assert.deepEqual(
    collect.url.map((value) => new URL(value).pathname),
    ["/", "/help", "/app"],
  );

  for (const url of collect.url) {
    const matches = gate.assertMatrix.filter(({ matchingUrlPattern }) =>
      new RegExp(matchingUrlPattern, "u").test(url),
    );
    assert.equal(matches.length, 1, url);
    const routeBudgets = url.endsWith("/app") ? budgets : [...budgets, seoBudget];
    const assertions = Object.fromEntries(
      routeBudgets.map(([audit, limit, value, aggregationMethod]) => [
        audit,
        ["error", { [limit]: value, aggregationMethod }],
      ]),
    );
    assert.deepEqual(matches[0]?.assertions, assertions, url);
  }
});
