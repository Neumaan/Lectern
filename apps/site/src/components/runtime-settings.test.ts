import {
  defaultProductSettings,
  projectPublicBranding,
  projectPublicContent,
  projectPublicFeatures,
  projectPublicLocalization,
  publicBrandingPath,
  publicContentPath,
  publicFeaturesPath,
  publicLocalizationPath,
} from "@acme/config";
import { afterEach, expect, test } from "vitest";
import { createLocalHttpServerHarness } from "../../../../tests/fakes/local-http-server.ts";
import { readRuntimeSettings } from "./runtime-settings.ts";

const server = createLocalHttpServerHarness();
const budget = { deadlineMs: 2_000, maxAttempts: 1 } as const;
const settings = {
  ...defaultProductSettings,
  appName: "Canvas & Co",
  localization: { ...defaultProductSettings.localization, locale: "ar", direction: "rtl" },
} as const;
const published: Readonly<Record<string, unknown>> = {
  [publicBrandingPath]: projectPublicBranding(settings),
  [publicContentPath]: projectPublicContent(settings),
  [publicFeaturesPath]: projectPublicFeatures(settings),
  [publicLocalizationPath]: projectPublicLocalization(settings),
};
const paths = [publicBrandingPath, publicContentPath, publicFeaturesPath, publicLocalizationPath];

/** Records what the page reports, the way it hands each fallback to the browser's `reportError`. */
function recorder() {
  const reports: string[] = [];
  return { reports, report: (error: Error) => reports.push(error.message) };
}

function sorted(values: readonly string[]) {
  return values.toSorted((a, b) => a.localeCompare(b));
}

afterEach(async () => {
  await server.close();
});

test("reads each published setting once and reports nothing when every read succeeds", async () => {
  const seen: string[] = [];
  const apiOrigin = await server.start((req, res) => {
    seen.push(req.url ?? "");
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(published[req.url ?? ""]));
  });
  const { reports, report } = recorder();

  const read = await readRuntimeSettings({ apiOrigin, budget, report });

  expect(read).toEqual({
    branding: published[publicBrandingPath],
    content: published[publicContentPath],
    features: published[publicFeaturesPath],
    localization: published[publicLocalizationPath],
  });
  expect(read.localization).toMatchObject({ locale: "ar", direction: "rtl" });
  expect(sorted(seen)).toEqual(sorted(paths));
  expect(reports).toEqual([]);
});

test("reports each failed read with its error code and keeps the build's values", async () => {
  const apiOrigin = await server.start((req, res) =>
    req.url === publicFeaturesPath
      ? res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(published[req.url]))
      : res.writeHead(503).end(),
  );
  const { reports, report } = recorder();

  const read = await readRuntimeSettings({ apiOrigin, budget, report });

  expect(read).toEqual({
    branding: undefined,
    content: undefined,
    features: published[publicFeaturesPath],
    localization: undefined,
  });
  expect(sorted(reports)).toEqual(
    sorted([publicBrandingPath, publicContentPath, publicLocalizationPath]).map(
      (path) => `The page uses the build's ${path}: the read failed with UPSTREAM_ERROR.`,
    ),
  );
});

test("reports a read that outlasts the build's deadline", async () => {
  // The fake API never answers, so only the deadline ends each read.
  const apiOrigin = await server.start(() => undefined);
  const { reports, report } = recorder();

  const read = await readRuntimeSettings({ apiOrigin, budget: { deadlineMs: 200, maxAttempts: 1 }, report });

  expect(read).toEqual({ branding: undefined, content: undefined, features: undefined, localization: undefined });
  expect(sorted(reports)).toEqual(
    sorted(paths).map((path) => `The page uses the build's ${path}: the read failed with TIMEOUT.`),
  );
});

test("reports an invalid API origin without a read", async () => {
  const { reports, report } = recorder();

  await readRuntimeSettings({ apiOrigin: "https://api.example.test/path", budget, report });

  expect(sorted(reports)).toEqual(
    sorted(paths).map((path) => `The page uses the build's ${path}: PUBLIC_API_ORIGIN is missing or invalid.`),
  );
});
