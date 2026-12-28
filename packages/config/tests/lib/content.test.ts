import { expect, test } from "vitest";
import {
  defaultPublicContent,
  mergePublicContent,
  projectPublicContent,
  publicContentPath,
  publicContentSchema,
  publishedSettingsEnvelopeSchema,
  SETTINGS_SCHEMA_VERSION,
} from "../../index.ts";

test("merges navigation and copy overrides with validated defaults", () => {
  expect(publicContentPath).toBe("/public/content");
  expect(SETTINGS_SCHEMA_VERSION).toBe(1);
  expect(defaultPublicContent.navigation.helpLabel).toBe("Help");
  expect(defaultPublicContent.copy.workspaceHeading).toBe("Workspace");
  expect(defaultPublicContent.copy.staffConsoleHeading).toBe("Staff console");
  expect(defaultPublicContent.copy.staffConsoleActorColumn).toBe("Staff member");
  expect(defaultPublicContent.copy.retryLabel).toBe("Retry");
  expect(defaultPublicContent.copy.referenceLabel).toBe("Reference");
  expect(defaultPublicContent.copy.notFoundSiteMessage).toBe(
    "Page not found. Check the URL or return to the homepage.",
  );

  const merged = mergePublicContent({
    navigation: { openWorkspaceLabel: "Launch studio" },
    copy: { homeTitle: "Studio Home", emptyArtifactsMessage: "Nothing enabled yet." },
  });
  expect(merged.navigation.openWorkspaceLabel).toBe("Launch studio");
  expect(merged.navigation.helpLabel).toBe("Help");
  expect(merged.copy.homeTitle).toBe("Studio Home");
  expect(merged.copy.emptyArtifactsMessage).toBe("Nothing enabled yet.");

  const projected = projectPublicContent({
    appName: "Studio",
    artifactTypes: [{ key: "slides", label: "Slides", available: true }],
    navigation: { publicSiteLabel: "Marketing" },
  });
  expect(projected.navigation.publicSiteLabel).toBe("Marketing");
  expect(projected.copy.workspaceHeading).toBe("Workspace");
});

test("rejects markup characters in public content and invalid envelopes", () => {
  expect(() => mergePublicContent({ copy: { homeTitle: "<script>alert(1)</script>" } })).toThrow();
  expect(() => publicContentSchema.parse({ navigation: {}, copy: {} })).toThrow();
  const valid = publishedSettingsEnvelopeSchema.parse({
    schemaVersion: 1,
    settingsVersion: 2,
    settings: {
      appName: "Studio",
      artifactTypes: [{ key: "slides", label: "Decks", available: false }],
    },
    publishedAt: "2026-12-23T12:00:00.000Z",
  });
  expect(valid.settingsVersion).toBe(2);
  expect(() =>
    publishedSettingsEnvelopeSchema.parse({
      schemaVersion: 99,
      settingsVersion: 0,
      settings: { appName: "Studio", artifactTypes: [{ key: "slides", label: "Decks", available: true }] },
      publishedAt: "2026-12-23T12:00:00.000Z",
    }),
  ).toThrow();
});
