import { expect, test } from "vitest";
import { appOrigin, uiRoutes, validateUiRoutes } from "./ui-routes.ts";

test("the audit registry includes the published help content and workspace entry", () => {
  expect(() => validateUiRoutes(uiRoutes)).not.toThrow();
  expect(uiRoutes.map(({ app, path }) => new URL(path, appOrigin(app)).pathname)).toEqual(["/", "/help", "/app"]);
  expect(uiRoutes.map(({ javascriptKiB }) => javascriptKiB)).toEqual([100, 100, 250]);
});

test("rejects a registry with either the help or workspace entry removed", () => {
  expect(() => validateUiRoutes(uiRoutes.filter(({ id }) => id !== "help"))).toThrow(
    "Every public content route must appear in the UI audit.",
  );
  expect(() => validateUiRoutes(uiRoutes.filter(({ id }) => id !== "workspace"))).toThrow(
    "The workspace entry route must appear in the UI audit.",
  );
});
