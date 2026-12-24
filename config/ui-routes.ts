import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { localStack as local } from "@acme/local-stack";

export const uiRoutes = [
  { id: "home", app: "site", path: "/", heading: "Home", javascriptKiB: 100 },
  { id: "help", app: "site", path: "/help", heading: "Help", javascriptKiB: 100 },
  { id: "workspace", app: "web", path: "/app", heading: "Workspace", javascriptKiB: 250 },
] as const;

export function appOrigin(app: keyof typeof local.ports) {
  return `http://${app === "web" ? local.workspaceHost : local.host}:${local.ports[app]}`;
}

export function publishedRoutes(contentRoot = new URL("../apps/site/src/content/docs/", import.meta.url)) {
  return readdirSync(contentRoot, { encoding: "utf8", recursive: true })
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => /\.mdx?$/u.test(file) && !file.split("/").some((segment) => segment.startsWith("_")))
    .map((file) => `/${file.replace(/(?:^|\/)index\.mdx?$|\.mdx?$/u, "")}`)
    .sort();
}

export type UiRoute = {
  id: string;
  app: keyof typeof local.ports;
  path: string;
  heading: string;
  javascriptKiB: number;
};

export function validateUiRoutes(routes: readonly UiRoute[]) {
  const published = publishedRoutes();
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
