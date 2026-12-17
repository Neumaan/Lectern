import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { localStack as local } from "@acme/local-stack";

export const uiRoutes = [
  { id: "home", app: "site", path: "/", heading: "Slides home", javascriptKiB: 100 },
  { id: "help", app: "site", path: "/help", heading: "Slides Help", javascriptKiB: 100 },
  { id: "workspace", app: "web", path: "/app", heading: "Workspace", javascriptKiB: 250 },
] as const;

export function appOrigin(app: keyof typeof local.ports) {
  return `http://${local.host}:${local.ports[app]}`;
}

export function validateUiRoutes(routes: readonly (typeof uiRoutes)[number][]) {
  const contentRoot = new URL("../apps/site/src/content/docs/", import.meta.url);
  const published = readdirSync(contentRoot, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.mdx?$/u.test(file))
    .map((file) => `/${file.replaceAll("\\", "/").replace(/(?:^|\/)index\.mdx?$|\.mdx?$/u, "")}`)
    .sort();
  const audited = routes
    .filter(({ app }) => app === "site")
    .map(({ path }) => path)
    .sort();
  assert.deepEqual(audited, published, "Every public content route must appear in the UI audit.");
  assert.deepEqual(
    routes.filter(({ app }) => app === "web").map(({ path }) => path),
    ["/app"],
    "The workspace entry route must appear in the UI audit.",
  );
}

if (import.meta.main) validateUiRoutes(uiRoutes);
