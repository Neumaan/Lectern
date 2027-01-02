// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  defaultProductSettings,
  marketingSettingsFor,
  projectPublicBranding,
  projectPublicContent,
  projectPublicFeatures,
  projectPublicLocalization,
  publicBrandingPath,
  publicContentPath,
  publicFeaturesPath,
  publicLocalizationPath,
} from "@acme/config";
import { afterEach, expect, test, vi } from "vitest";
import { createLocalHttpServerHarness } from "../../../../tests/fakes/local-http-server.ts";
import { refreshRuntimeConfig } from "./runtime-config-client.ts";

const apiServer = createLocalHttpServerHarness();

afterEach(async () => {
  await apiServer.close();
  vi.unstubAllGlobals();
  document.head.innerHTML = "";
  document.body.innerHTML = "";
  document.title = "";
});

async function servePublished(content: ReturnType<typeof projectPublicContent>) {
  const routes = new Map<string, unknown>([
    [publicBrandingPath, projectPublicBranding(defaultProductSettings)],
    [publicContentPath, content],
    [publicFeaturesPath, projectPublicFeatures(defaultProductSettings)],
    [publicLocalizationPath, projectPublicLocalization(defaultProductSettings)],
  ]);
  return apiServer.start((req, res) => {
    const body = routes.get(req.url ?? "");
    if (body === undefined) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
  });
}

test("runtime-config-client exposes refreshRuntimeConfig using shared helpers", () => {
  const source = readFileSync(join(process.cwd(), "apps/site/src/lib/runtime-config-client.ts"), "utf8");
  expect(source).toContain("export async function refreshRuntimeConfig");
  expect(source).toContain("readRuntimeSettings");
  expect(source).toContain("applyBranding");
  expect(source).toContain("applyDocumentTitle");
});

function buildHeroTestDom() {
  document.head.innerHTML = '<meta name="description" content="Built description" />';
  document.title = "Built — Lectern";
  document.body.innerHTML = [
    '<header><a class="site-title"><span>Lectern</span></a></header>',
    "<main data-story>",
    '<h1 data-marketing-headline="hero">Initial hero</h1>',
    '<a data-marketing-action="hero">Initial CTA</a>',
    '<p data-story-copy="outline">Old outline</p>',
    '<p data-story-copy="slides">Old slides</p>',
    '<p data-story-copy="room">Old room</p>',
    '<p data-story-copy="files">Old files</p>',
    "<span data-story-label>Old label</span>",
    '<span data-story-label data-story-step-prefix="Step 1">Step 1 · Old label</span>',
    "<p data-invitation-notice>Old notice</p>",
    "<span data-marketing-copyright>© Old</span>",
    "</main>",
  ].join("");
}

function buildUpdatedMarketingContent() {
  const baseMarketing = marketingSettingsFor(defaultProductSettings);
  const updatedMarketing = {
    ...baseMarketing,
    sections: baseMarketing.sections.map((section) =>
      section.key === "hero"
        ? {
            ...section,
            headline: "Fresh published hero",
            action: { label: "Start now", href: "/sign-up" as const },
          }
        : section,
    ),
    storyCopy: {
      outline: "Updated outline.",
      slides: "Updated slides.",
      room: "Updated room.",
      files: "Updated files.",
    },
    storyLabel: "Live sample",
    invitationNotice: "Updated invite notice.",
    copyright: "© Fresh Co",
    searchMetadata: [{ page: "/" as const, title: "Fresh SEO Title", description: "Fresh SEO description." }],
  };
  return projectPublicContent({
    ...defaultProductSettings,
    copy: { homeTitle: "Home", titleTemplate: "{heading} — {appName}" },
    marketing: updatedMarketing,
  });
}

function expectUpdatedMarketingDom() {
  const text = (selector: string) => document.querySelector(selector)?.textContent;
  expect(text('[data-marketing-headline="hero"]')).toBe("Fresh published hero");
  expect(text('[data-marketing-action="hero"]')).toBe("Start now");
  expect(text('[data-story-copy="outline"]')).toBe("Updated outline.");
  expect(text('[data-story-copy="slides"]')).toBe("Updated slides.");
  expect(text('[data-story-copy="room"]')).toBe("Updated room.");
  expect(text('[data-story-copy="files"]')).toBe("Updated files.");
  expect(text("[data-story-label]")).toBe("Live sample");
  expect(text("[data-story-step-prefix]")).toBe("Step 1 · Live sample");
  expect(text("[data-invitation-notice]")).toBe("Updated invite notice.");
  expect(text("[data-marketing-copyright]")).toBe("© Fresh Co");
  expect(document.querySelector('meta[name="description"]')?.getAttribute("content")).toBe(
    "Fresh SEO description.",
  );
  expect(document.title).toBe("Fresh SEO Title — Lectern");
}

test("applies published marketing content, preserves hero heading over homeTitle, and updates metadata", async () => {
  vi.stubGlobal("reportError", () => {});
  window.history.replaceState(null, "", "/");
  buildHeroTestDom();
  const apiOrigin = await servePublished(buildUpdatedMarketingContent());
  let copyUpdatedEvents = 0;
  document.addEventListener("site:copy-updated", () => {
    copyUpdatedEvents += 1;
  });
  await refreshRuntimeConfig({
    apiOrigin,
    budget: { deadlineMs: 2_000, maxAttempts: 1 },
    builtTitleTemplate: "{heading} — {appName}",
  });
  expectUpdatedMarketingDom();
  expect(copyUpdatedEvents).toBe(1);
});

test("does not overwrite homepage h1 with copy.homeTitle when data-story is present without marketing payload", async () => {
  vi.stubGlobal("reportError", () => {});
  window.history.replaceState(null, "", "/");
  document.head.innerHTML = '<meta name="description" content="Built description" />';
  document.body.innerHTML = `
    <header><a class="site-title"><span>Lectern</span></a></header>
    <main data-story><h1>Write one paragraph.</h1></main>
  `;

  const content = projectPublicContent({
    ...defaultProductSettings,
    copy: { homeTitle: "Home", homeDescription: "Published home description." },
  });
  const apiOrigin = await servePublished(content);

  await refreshRuntimeConfig({
    apiOrigin,
    budget: { deadlineMs: 2_000, maxAttempts: 1 },
    builtTitleTemplate: "{heading} — {appName}",
  });

  expect(document.querySelector("main h1")?.textContent).toBe("Write one paragraph.");
  expect(document.title).toBe("Home | Lectern");
  expect(document.querySelector('meta[name="description"]')?.getAttribute("content")).toBe(
    "Published home description.",
  );
});
