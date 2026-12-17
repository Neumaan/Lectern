import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { appOrigin, uiRoutes } from "./ui-routes.ts";

test("the audit registry includes the published help content and workspace entry", () => {
  const contentRoot = fileURLToPath(new URL("../apps/site/src/content/docs/", import.meta.url));
  const sitePaths = readdirSync(contentRoot, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.mdx?$/u.test(file))
    .map((file) => `/${file.replaceAll("\\", "/").replace(/(?:^|\/)index\.mdx?$|\.mdx?$/u, "")}`)
    .sort();
  expect(
    uiRoutes
      .filter(({ app }) => app === "site")
      .map(({ path }) => path)
      .sort(),
  ).toEqual(sitePaths);
  expect(uiRoutes.filter(({ app }) => app === "web").map(({ path }) => path)).toEqual(["/app"]);
  expect(uiRoutes.map(({ app, path }) => new URL(path, appOrigin(app)).pathname)).toEqual(["/", "/help", "/app"]);
  expect(uiRoutes.map(({ javascriptKiB }) => javascriptKiB)).toEqual([100, 100, 250]);
});
