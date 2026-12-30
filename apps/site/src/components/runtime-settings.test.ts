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
const published: Readonly<Record<string, unknown>> = {
  [publicBrandingPath]: projectPublicBranding(defaultProductSettings),
  [publicContentPath]: projectPublicContent(defaultProductSettings),
  [publicFeaturesPath]: projectPublicFeatures(defaultProductSettings),
  [publicLocalizationPath]: projectPublicLocalization(defaultProductSettings),
};

/** Starts the fake API. It publishes the paths in `answered` and fails every other read with a 503. */
async function readAgainst(answered: readonly string[], replies = published) {
  const apiOrigin = await server.start((req, res) =>
    answered.includes(req.url ?? "")
      ? res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(replies[req.url ?? ""]))
      : res.writeHead(503).end(),
  );
  const reports: string[] = [];
  const read = await readRuntimeSettings({ apiOrigin, budget, report: (error) => reports.push(error.message) });
  return { read, reports: reports.toSorted((a, b) => a.localeCompare(b)) };
}

afterEach(async () => {
  await server.close();
});

test("reads each published setting and reports nothing when every read succeeds", async () => {
  const { read, reports } = await readAgainst(Object.keys(published));

  expect(read).toEqual({
    branding: published[publicBrandingPath],
    content: published[publicContentPath],
    features: published[publicFeaturesPath],
    localization: published[publicLocalizationPath],
  });
  expect(reports).toEqual([]);
});

test("applies the published copy when a newer API sends a label this build does not know", async () => {
  const content = projectPublicContent({ ...defaultProductSettings, copy: { homeLead: "Published lead" } });
  const newer = { ...content, uiLabels: { ...content.uiLabels, dockPanel: "Dock panel" } };
  const { read, reports } = await readAgainst(Object.keys(published), {
    ...published,
    [publicContentPath]: newer,
  });

  expect(read.content).toEqual(content);
  expect(reports).toEqual([]);
});

test("reports each failed read with its error code and keeps the build's values", async () => {
  const { read, reports } = await readAgainst([publicFeaturesPath]);

  expect(read).toEqual({
    branding: undefined,
    content: undefined,
    features: published[publicFeaturesPath],
    localization: undefined,
  });
  expect(reports).toEqual(
    [publicBrandingPath, publicContentPath, publicLocalizationPath].map(
      (path) => `The page uses the build's ${path}: the read failed with UPSTREAM_ERROR.`,
    ),
  );
});
