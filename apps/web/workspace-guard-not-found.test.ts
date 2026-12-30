import {
  defaultBranding,
  defaultLocalization,
  defaultPublicContent,
  publicBrandingPath,
  publicContentPath,
  publicLocalizationPath,
} from "@acme/config";
import { afterEach, expect, test } from "vitest";
import { createFetchHarness } from "../../tests/fakes/fetch-harness.ts";
import { apiOrigin, requestPath } from "./tests/server-helpers.ts";
import { escapeHtml, renderNotFoundResponse } from "./workspace-guard-not-found.ts";

const fetchHarness = createFetchHarness();

afterEach(() => {
  fetchHarness.reset();
  fetchHarness.restore();
});

function publicReads(byPath: Record<string, () => Response>) {
  const requested: string[] = [];
  fetchHarness.respondWith((input) => {
    const path = requestPath(input);
    requested.push(path);
    return byPath[path]?.() ?? new Response("unexpected", { status: 500 });
  });
  fetchHarness.install();
  return requested;
}

function render(method = "GET") {
  const warnings: string[] = [];
  const deps = { apiOrigin, checkDeadlineMs: 300, warn: (message: string) => warnings.push(message) };
  const reply = renderNotFoundResponse(deps, new Request("https://app.example.test/app/missing", { method }));
  return { reply, warnings };
}

test("escapes markup characters and leaves other text unchanged", () => {
  expect(escapeHtml(`<a href="x">Tom & Jerry's</a>`)).toBe(
    "&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry's&lt;/a&gt;",
  );
  expect(escapeHtml("Plain heading")).toBe("Plain heading");
});

test("reads published content, localization and branding from the API origin", async () => {
  const requested = publicReads({
    [publicContentPath]: () => Response.json(defaultPublicContent),
    [publicLocalizationPath]: () => Response.json({ ...defaultLocalization, locale: "fr-FR" }),
    [publicBrandingPath]: () => Response.json({ ...defaultBranding, appName: "Decks & Co" }),
  });
  const { reply, warnings } = render();
  const response = await reply;
  expect(new Set(requested)).toEqual(new Set([publicBrandingPath, publicContentPath, publicLocalizationPath]));
  expect(requested).toHaveLength(3);
  expect([response.status, response.headers.get("content-type")]).toEqual([404, "text/html; charset=utf-8"]);
  const html = await response.text();
  expect(html).toContain('<html lang="fr-FR" dir="ltr">');
  expect(html).toContain("<title>Page not found | Decks &amp; Co</title>");
  expect(warnings).toEqual([]);
});

test("shows the published copy when a newer API sends settings this server does not know", async () => {
  const copy = { ...defaultPublicContent.copy, notFoundHeading: "Nothing here" };
  const uiLabels = { ...defaultPublicContent.uiLabels, dockPanel: "Dock panel" };
  publicReads({
    [publicContentPath]: () => Response.json({ ...defaultPublicContent, copy, uiLabels }),
    [publicLocalizationPath]: () =>
      Response.json({ ...defaultLocalization, locale: "fr-FR", calendar: "gregory" }),
    [publicBrandingPath]: () => Response.json({ ...defaultBranding, appName: "Studio", logoUrl: "/logo.svg" }),
  });
  const { reply, warnings } = render();
  const html = await (await reply).text();
  expect(html).toContain('<html lang="fr-FR" dir="ltr">');
  expect(html).toContain("<title>Nothing here | Studio</title>");
  expect(warnings).toEqual([]);
});

test("falls back only for the published read that failed and names its error code", async () => {
  publicReads({
    [publicContentPath]: () => Response.json(defaultPublicContent),
    [publicLocalizationPath]: () => new Response("down", { status: 503 }),
    [publicBrandingPath]: () => Response.json({ ...defaultBranding, appName: "Studio" }),
  });
  const { reply, warnings } = render();
  const html = await (await reply).text();
  expect(html).toContain(`<html lang="${defaultLocalization.locale}" dir="${defaultLocalization.direction}">`);
  expect(html).toContain("<title>Page not found | Studio</title>");
  expect(warnings).toEqual([
    "Workspace not-found page uses the default localization: the published localization is unavailable (UPSTREAM_ERROR).",
  ]);
});

test("answers HEAD with the 404 status and no body", async () => {
  publicReads({
    [publicContentPath]: () => Response.json(defaultPublicContent),
    [publicLocalizationPath]: () => Response.json(defaultLocalization),
    [publicBrandingPath]: () => Response.json(defaultBranding),
  });
  const response = await render("HEAD").reply;
  expect([response.status, response.headers.get("content-type"), await response.text()]).toEqual([
    404,
    "text/html; charset=utf-8",
    "",
  ]);
});
