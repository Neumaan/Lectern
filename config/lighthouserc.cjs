const { chromium } = require("@playwright/test");
const { appOrigin, uiRoutes } = require("./ui-routes.ts");

/** @param {string} value */
function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

const assertions = {
  "categories:performance": ["error", { minScore: 0.95, aggregationMethod: "median" }],
  "categories:accessibility": ["error", { minScore: 1, aggregationMethod: "pessimistic" }],
  "categories:best-practices": ["error", { minScore: 0.95, aggregationMethod: "pessimistic" }],
  "largest-contentful-paint": ["error", { maxNumericValue: 2500, aggregationMethod: "median" }],
  "cumulative-layout-shift": ["error", { maxNumericValue: 0.1, aggregationMethod: "median" }],
  "total-blocking-time": ["error", { maxNumericValue: 200, aggregationMethod: "median" }],
  "total-byte-weight": ["error", { maxNumericValue: 512000, aggregationMethod: "median" }],
};

/** @param {number} javascriptKiB */
function scriptBudget(javascriptKiB) {
  return {
    "resource-summary:script:size": [
      "error",
      { maxNumericValue: javascriptKiB * 1024, aggregationMethod: "median" },
    ],
  };
}

module.exports = {
  ci: {
    collect: {
      url: uiRoutes.map(({ app, path }) => `${appOrigin(app)}${path}`),
      chromePath: chromium.executablePath(),
      puppeteerScript: "tests/playwright/lighthouse-workspace.ts",
      // Playwright launches this Chromium without its sandbox by default. Lighthouse needs the same
      // flag on Linux hosts that block unprivileged user namespaces, such as Ubuntu 23.10 and later.
      puppeteerLaunchOptions: { args: ["--lang=en-US", "--no-sandbox"] },
      numberOfRuns: 3,
      settings: {
        formFactor: "mobile",
        screenEmulation: { mobile: true, width: 360, height: 800, deviceScaleFactor: 2, disabled: false },
        throttlingMethod: "simulate",
        throttling: { rttMs: 150, throughputKbps: 1638.4, cpuSlowdownMultiplier: 4 },
        disableStorageReset: true,
        locale: "en-US",
      },
    },
    assert: {
      assertMatrix: uiRoutes.map(({ app, path, javascriptKiB }) => ({
        matchingUrlPattern: `^${escapeRegExp(appOrigin(app) + path)}${path === "/" ? "" : "/?"}$`,
        assertions:
          app === "web"
            ? { ...assertions, ...scriptBudget(javascriptKiB) }
            : {
                ...assertions,
                ...scriptBudget(javascriptKiB),
                "categories:seo": ["error", { minScore: 0.95, aggregationMethod: "pessimistic" }],
              },
      })),
    },
    upload: {
      target: "filesystem",
      outputDir: "reports/ui/lighthouse",
    },
  },
};
