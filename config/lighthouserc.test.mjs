import assert from "node:assert/strict";
import { test } from "vitest";
import config from "./lighthouserc.cjs";

const required = {
  "categories:performance": ["error", { minScore: 0.95, aggregationMethod: "median" }],
  "categories:accessibility": ["error", { minScore: 1, aggregationMethod: "pessimistic" }],
  "categories:best-practices": ["error", { minScore: 0.95, aggregationMethod: "pessimistic" }],
  "largest-contentful-paint": ["error", { maxNumericValue: 2500, aggregationMethod: "median" }],
  "cumulative-layout-shift": ["error", { maxNumericValue: 0.1, aggregationMethod: "median" }],
  "total-blocking-time": ["error", { maxNumericValue: 200, aggregationMethod: "median" }],
};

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
    const assertions = {
      ...required,
      ...(url.endsWith("/app")
        ? {}
        : { "categories:seo": ["error", { minScore: 0.95, aggregationMethod: "pessimistic" }] }),
    };
    assert.deepEqual(matches[0]?.assertions, assertions, url);
  }
});
