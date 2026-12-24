import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "vitest";
import { appOrigin, publishedRoutes, uiRoutes, validateUiRoutes, type UiRoute } from "./ui-routes.ts";

test("the audit registry includes the published help content and workspace entry", () => {
  expect(() => validateUiRoutes(uiRoutes)).not.toThrow();
  expect(uiRoutes.map(({ app, path }) => new URL(path, appOrigin(app)).pathname)).toEqual(["/", "/help", "/app"]);
  expect(uiRoutes.map(({ javascriptKiB }) => javascriptKiB)).toEqual([100, 100, 250]);
  expect(appOrigin("site")).toBe("http://127.0.0.1:4321");
  expect(appOrigin("web")).toBe("http://workspace.localhost:5173");
});

test("rejects a registry with either the help or workspace entry removed", () => {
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
  expect(() => validateUiRoutes([...uiRoutes, { ...uiRoutes[2], id: "other", path: "/other" }])).toThrow(
    "The workspace entry route must appear in the UI audit.",
  );
});

test("validates regardless of site route ordering and ignores unrelated app routes", () => {
  const reversed: UiRoute[] = [...uiRoutes].reverse();
  expect(() => validateUiRoutes(reversed)).not.toThrow();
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
