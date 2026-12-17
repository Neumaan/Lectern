import local from "./local-stack.json" with { type: "json" };

export const uiRoutes = [
  { id: "home", app: "site", path: "/", heading: "Create and share decks", javascriptKiB: 100 },
  { id: "help", app: "site", path: "/help", heading: "Slides Help", javascriptKiB: 100 },
  { id: "workspace", app: "web", path: "/app", heading: "Workspace", javascriptKiB: 250 },
] as const;

export function appOrigin(app: keyof typeof local.ports) {
  return `http://${local.host}:${local.ports[app]}`;
}
