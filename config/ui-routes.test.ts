import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "vitest";
import { APP_ROUTES } from "@acme/config";
import {
  accountPages,
  appOrigin,
  publishedRoutes,
  uiRoutes,
  validateAccountPages,
  validateUiRoutes,
  workspacePages,
  type UiRoute,
} from "./ui-routes.ts";

test("the audit registry includes the published help content, injected public routes, and workspace entry", () => {
  expect(() => validateUiRoutes(uiRoutes)).not.toThrow();
  expect(uiRoutes.map(({ app, path }) => new URL(path, appOrigin(app)).pathname)).toEqual([
    "/",
    "/pricing",
    "/features",
    "/contact",
    "/help",
    "/help/plans",
    "/help/credits",
    "/help/payments",
    "/help/cancelling",
    "/app",
    "/help/sign-in",
  ]);
  expect(uiRoutes.map(({ javascriptKiB }) => javascriptKiB)).toEqual([
    100, 100, 100, 100, 100, 100, 100, 100, 100, 250, 100,
  ]);
  expect(appOrigin("site")).toBe("http://site.workspace.localhost:4321");
  expect(appOrigin("web")).toBe("http://workspace.localhost:5173");
});

test("rejects a registry with either the help or workspace entry removed", () => {
  const workspaceRoute = uiRoutes.find((route) => route.id === "workspace");
  if (!workspaceRoute) throw new Error("Expected workspace route in uiRoutes");
  expect(() => validateUiRoutes(uiRoutes.filter(({ id }) => id !== "help"))).toThrow(
    "Every public content route must appear in the UI audit.",
  );
  expect(() => validateUiRoutes(uiRoutes.filter(({ id }) => id !== "workspace"))).toThrow(
    "The workspace entry route must appear in the UI audit.",
  );
  expect(() => validateUiRoutes([...uiRoutes, { ...uiRoutes[0], id: "extra", path: "/extra" }])).toThrow(
    "Every public content route must appear in the UI audit.",
  );
  expect(() => validateUiRoutes(uiRoutes.filter(({ app }) => app !== "web"))).toThrow(
    "The workspace entry route must appear in the UI audit.",
  );
  expect(() => validateUiRoutes([...uiRoutes, { ...workspaceRoute, id: "other", path: "/other" }])).toThrow(
    "The workspace entry route must appear in the UI audit.",
  );
});

test("validates regardless of site route ordering and ignores unrelated app routes", () => {
  const reversed: UiRoute[] = [...uiRoutes].reverse();
  expect(() => validateUiRoutes(reversed)).not.toThrow();
});

test("the accessibility audit covers every workspace page as the visitor who sees it", () => {
  expect(() => validateAccountPages(accountPages)).not.toThrow();
  expect(accountPages.map(({ path, visitor }) => `${visitor} ${path}`)).toEqual([
    "guest /sign-in",
    "guest /sign-up",
    "customer /app/settings/preferences",
    "customer /app/settings/profile",
    "customer /app/settings/security",
    "customer /app/billing",
    "customer /app/billing/checkout/return",
    "customer /app/billing/credits",
    "customer /app/billing/invoices",
    "customer /app/create",
    "staff /admin",
    "staff /admin/config",
  ]);
});

test("fails when a workspace page is added without an audit entry, or an entry has no page", () => {
  const withBilling = workspacePages({ ...APP_ROUTES, billing: "/app/settings/billing" });
  expect(withBilling).toContain("/app/settings/billing");
  expect(() => validateAccountPages(accountPages, withBilling)).toThrow(
    "Every workspace page must appear in the accessibility audit.",
  );
  expect(() => validateAccountPages(accountPages.slice(1))).toThrow(
    "Every workspace page must appear in the accessibility audit.",
  );
  expect(() =>
    validateAccountPages([...accountPages, { path: "/app/gone", visitor: "customer", heading: "Gone" }]),
  ).toThrow("Every workspace page must appear in the accessibility audit.");
});

function routesForFiles(files: readonly string[]) {
  const root = mkdtempSync(join(tmpdir(), "slides-routes-"));
  try {
    for (const file of files) {
      const path = join(root, file);
      mkdirSync(join(path, ".."), { recursive: true });
      writeFileSync(path, "# Page");
    }
    return publishedRoutes(pathToFileURL(root));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("derives published routes from Markdown and MDX files, flattening index pages", () => {
  expect(
    routesForFiles([
      "index.mdx",
      "help.mdx",
      "notes.md",
      "ignored.txt",
      "guide/index.md",
      "guide/deep/page.mdx",
      "release.mdx.md",
      "Other/Index.md",
      "draft.mdx.bak",
      "index.mdx-notes.mdx",
      "myindex.mdx",
    ]),
  ).toEqual([
    "/",
    "/Other/Index",
    "/guide",
    "/guide/deep/page",
    "/help",
    "/index.mdx-notes",
    "/myindex",
    "/notes",
    "/release.mdx",
  ]);
});

test("ignores underscore-prefixed private files and directories", () => {
  expect(
    routesForFiles([
      "index.mdx",
      "_private.mdx",
      "_partials/snippet.md",
      "guide/_draft/page.mdx",
      "guide_notes.md",
    ]),
  ).toEqual(["/", "/guide_notes"]);
});
