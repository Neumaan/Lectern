const { builtinModules } = require("node:module");
const { parseSync } = require("@swc/core");

parseSync("", { syntax: "typescript" });

const tests = "(?:^tests/|^playwright|(?:^|/)tests/|\\.(?:test|spec|e2e)\\.[cm]?[jt]sx?$)";
const browserOrEdge = "^(?:apps/web/src/|apps/site/src/(?:client|edge)/|packages/ui/)";
const nodeOnly = "^packages/(?:logger|db|auth|billing)(?:/|$)|(?:^|/)node_modules/(?:pg|pino|dodopayments)(?:/|$)";
const builtins = `^(?:node:|(?:${builtinModules.join("|")})$)`;
const siteCollections = "^apps/site/src/content\\.config\\.ts$";

/** @type {import("dependency-cruiser").IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "private-package-entry",
      severity: "error",
      from: { pathNot: "^packages/" },
      to: { path: "^packages/[^/]+/(?!index\\.ts$)" },
    },
    {
      name: "private-package-entry-across-packages",
      severity: "error",
      from: { path: "^packages/([^/]+)/", pathNot: "^packages/[^/]+/tests/" },
      to: { path: "^packages/[^/]+/(?!index\\.ts$)", pathNot: "^packages/$1/" },
    },
    {
      name: "workspace-package-name",
      severity: "error",
      from: { pathNot: "^packages/" },
      to: { path: "^packages/[^/]+/index\\.ts$", dependencyTypes: ["local"] },
    },
    {
      name: "workspace-package-name-across-packages",
      severity: "error",
      from: { path: "^packages/([^/]+)/" },
      to: { path: "^packages/[^/]+/index\\.ts$", pathNot: "^packages/$1/", dependencyTypes: ["local"] },
    },
    {
      name: "tests-through-entrypoints",
      severity: "error",
      from: { path: "^packages/([^/]+)/tests/" },
      to: { path: "^packages/[^/]+/(?!index\\.ts$)", pathNot: "^packages/$1/tests/" },
    },
    {
      name: "production-to-test",
      severity: "error",
      from: { pathNot: tests },
      to: { path: tests },
    },
    {
      name: "production-to-dev-dependency",
      severity: "error",
      from: { path: "^(?:apps/[^/]+/src/|packages/)", pathNot: tests },
      to: { dependencyTypes: ["npm-dev", "npm-no-pkg"] },
    },
    {
      name: "app-to-app",
      severity: "error",
      from: { path: "^apps/([^/]+)/" },
      to: { path: "^apps/", pathNot: "^apps/$1/" },
    },
    {
      name: "package-to-app",
      severity: "error",
      from: { path: "^packages/" },
      to: { path: "^apps/" },
    },
    {
      name: "browser-to-node",
      severity: "error",
      from: { path: browserOrEdge, pathNot: tests },
      to: { path: [nodeOnly, builtins], reachable: true },
    },
    {
      name: "api-to-browser",
      severity: "error",
      from: { path: "^apps/api/" },
      to: { path: [browserOrEdge, "(?:^|/)node_modules/react-dom/"], reachable: true },
    },
    {
      name: "unresolved",
      severity: "error",
      from: { pathNot: siteCollections },
      to: { couldNotResolve: true },
    },
    {
      name: "unresolved-site-content",
      severity: "error",
      from: { path: siteCollections },
      to: { couldNotResolve: true, pathNot: "^astro:content$" },
    },
    {
      name: "circular",
      severity: "error",
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    parser: "swc",
    exclude: "(?:^|/)(?:\\.astro|\\.turbo|dist)/",
    doNotFollow: { path: "(?:^|/)node_modules/" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["node", "import", "require", "default", "types"],
    },
  },
};
