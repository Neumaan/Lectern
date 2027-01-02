import type { FastifyInstance } from "fastify";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  contract,
  operatorConfigContract,
  privateAccountContract,
  privateRpcPrefix,
  workspaceRpcMethods,
} from "@acme/api-contract";
import {
  ADMIN_CONFIG_PATH,
  ADMIN_PATH,
  APP_ROUTES,
  CONFIG_HISTORY_PATH,
  GOOGLE_SIGN_IN_CALLBACK_PATH,
  READINESS_PATH,
  SIGN_IN_SESSION_PATH,
  SIGN_IN_SESSION_REVERIFY_PATH,
  SIGN_OUT_EVERYWHERE_PATH,
  SIGN_OUT_PATH,
} from "@acme/config";
import { tenantIdSchema } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { defaultLimits, defaultProviders, limitsFor } from "@acme/config";
import { z } from "zod";
import { createMigratedPgliteDatabase } from "../../../tests/fakes/runtime-config-harness.ts";
import { createEventStateSource } from "./event-stream.ts";
import { createApi } from "./index.ts";

type RouteEntry = { readonly method: string; readonly path: string; readonly cells: readonly string[] };
type ParseState = { section: string | undefined; inTable: boolean; sawSeparator: boolean };

const accessReviewPath = resolve(import.meta.dirname, "../../../docs/access-review.md");
const requiredColumnCount = 9;
const testTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000005");
const fullMethods = new Set(["GET", "HEAD", "TRACE", "DELETE", "OPTIONS", "PATCH", "PUT", "POST", "QUERY"]);

const stripBackticks = (value: string) => value.replace(/^`|`$/gu, "");
const routeKey = (entry: { method: string; path: string }) => `${entry.method.toUpperCase()} ${entry.path}`;
const splitTableRow = (line: string) =>
  line
    .trim()
    .replace(/^\|/u, "")
    .replace(/\|$/u, "")
    .split("|")
    .map((cell) => cell.trim());

function isRouteTableHeader(cells: readonly string[]): boolean {
  return (
    cells.length === requiredColumnCount &&
    cells[0]?.toLowerCase() === "path" &&
    cells[1]?.toLowerCase() === "method"
  );
}

function appendRow(sections: Map<string, RouteEntry[]>, section: string, cells: string[]): void {
  const path = stripBackticks(cells[0] ?? "");
  const methods = (cells[1] ?? "").split(",").map((part) => stripBackticks(part.trim()));
  const entries = sections.get(section) ?? [];
  for (const method of methods) entries.push({ method, path, cells });
  sections.set(section, entries);
}

function stepTableState(state: ParseState, line: string, sections: Map<string, RouteEntry[]>): void {
  const heading = /^###\s+(.+)$/u.exec(line);
  if (heading?.[1] !== undefined) {
    state.section = heading[1].trim();
    state.inTable = false;
    state.sawSeparator = false;
    return;
  }
  if (!line.startsWith("|") || state.section === undefined) {
    state.inTable = false;
    state.sawSeparator = false;
    return;
  }
  const cells = splitTableRow(line);
  if (!state.inTable) {
    state.inTable = isRouteTableHeader(cells);
    state.sawSeparator = false;
    return;
  }
  if (!state.sawSeparator) {
    state.sawSeparator = true;
    return;
  }
  appendRow(sections, state.section, cells);
}

function parseAccessReview(markdown: string): ReadonlyMap<string, readonly RouteEntry[]> {
  const sections = new Map<string, RouteEntry[]>();
  const state: ParseState = { section: undefined, inTable: false, sawSeparator: false };
  for (const rawLine of markdown.split(/\r?\n/u)) stepTableState(state, rawLine.trim(), sections);
  return sections;
}

const orpcProcedureSchema = z.object({
  "~orpc": z.object({ route: z.object({ method: z.string().min(1), path: z.string().startsWith("/") }) }),
});

function collectContractRoutes(
  router: unknown,
  prefix = "",
  results: Array<{ method: string; path: string }> = [],
) {
  if (typeof router !== "object" || router === null) return results;
  for (const [, value] of Object.entries(router)) {
    const parsed = orpcProcedureSchema.safeParse(value);
    if (parsed.success) {
      results.push({
        method: parsed.data["~orpc"].route.method.toUpperCase(),
        path: `${prefix}${parsed.data["~orpc"].route.path}`,
      });
    } else {
      collectContractRoutes(value, prefix, results);
    }
  }
  return results;
}

function expandTreeMethods(methodsText: string, fullPath: string): Array<{ method: string; path: string }> {
  const rawMethods = methodsText.split(",").map((part) => part.trim().toUpperCase());
  if (rawMethods.length === fullMethods.size && rawMethods.every((m) => fullMethods.has(m))) {
    return [{ method: "ALL", path: fullPath }];
  }
  const hasGet = rawMethods.includes("GET");
  return rawMethods
    .filter((method) => !(method === "HEAD" && hasGet))
    .map((method) => ({ method, path: fullPath }));
}

function resolveTreePath(prefixByDepth: Map<number, string>, depth: number, segment: string): string {
  const parent = depth === 0 ? "" : (prefixByDepth.get(depth - 1) ?? "");
  const joiner = segment === "*" && parent.length > 0 && !parent.endsWith("/") ? "/" : "";
  const fullPath = `${parent}${joiner}${segment}`;
  prefixByDepth.set(depth, fullPath);
  for (const key of [...prefixByDepth.keys()]) {
    if (key > depth) prefixByDepth.delete(key);
  }
  return fullPath;
}

/** Parses `api.printRoutes({ commonPrefix: false })` tree lines into `{ method, path }` entries. */
function parseFastifyRouteTree(tree: string): Array<{ method: string; path: string }> {
  const routes: Array<{ method: string; path: string }> = [];
  const prefixByDepth = new Map<number, string>();
  for (const line of tree.split(/\r?\n/u)) {
    const match = /^(.*?)([├└]──)\s+([^\s]+)(?:\s+\(([^)]+)\))?$/u.exec(line);
    if (match === null) continue;
    const depth = Math.floor((match[1] ?? "").length / 4);
    const fullPath = resolveTreePath(prefixByDepth, depth, match[3] ?? "");
    if (match[4] !== undefined) routes.push(...expandTreeMethods(match[4], fullPath));
  }
  return routes;
}

function findRouteMismatches(documented: readonly RouteEntry[], registered: ReadonlySet<string>) {
  const documentedKeys = new Set(documented.map(routeKey));
  return {
    missing: [...registered].filter((key) => !documentedKeys.has(key)).sort(),
    extra: [...documentedKeys].filter((key) => !registered.has(key)).sort(),
  };
}

async function createFullApiForReview() {
  const database = await createMigratedPgliteDatabase({ useRuntimeRole: true });
  const api = createApi(undefined, {
    database,
    staffAuthorization: { operationsTenantId: testTenantId, staffSecondFactorMaxAgeSeconds: 900 },
    clerkWebhook: {
      tenantId: testTenantId,
      signingSecret: `whsec_${Buffer.from("Synthetic webhook key").toString("base64")}`,
      toleranceSeconds: 300,
    },
    dodoWebhook: {
      tenantId: testTenantId,
      signingSecret: `whsec_${Buffer.from("Synthetic dodo key").toString("base64")}`,
      toleranceSeconds: 300,
    },
    billing: {
      dodo: { ...limitsFor("http", defaultLimits), ...defaultProviders.dodo, apiKey: "synthetic" },
      catalogCheck: limitsFor("catalogCheck", defaultLimits),
      checkout: limitsFor("checkout", defaultLimits),
      purchaseSync: limitsFor("purchaseSync", defaultLimits),
    },
    webhookHarness: {
      enabled: true,
      provider: "test",
      tenantId: testTenantId,
      signingSecret: "test-harness-secret",
    },
    eventStreamSource: createEventStateSource({ ok: true }, { maxHistory: 2 }),
  });
  onTestFinished(() => api.close());
  await api.ready();
  return api;
}

function collectRegisteredRoutes(api: Pick<FastifyInstance, "printRoutes" | "hasRoute">): Set<string> {
  const registered = new Set(parseFastifyRouteTree(api.printRoutes({ commonPrefix: false })).map(routeKey));
  // Fastify's printRoutes omits POST /private/rpc/* when sibling ALL /private/* exists; verify directly.
  if (api.hasRoute({ method: "POST", url: `${privateRpcPrefix}/*` })) registered.add(`POST ${privateRpcPrefix}/*`);
  for (const [path, method] of workspaceRpcMethods) registered.add(routeKey({ method, path }));
  const contracts = [
    ...collectContractRoutes(contract, "/rpc"),
    ...collectContractRoutes(operatorConfigContract),
    ...collectContractRoutes(privateAccountContract),
  ];
  for (const route of contracts) registered.add(routeKey(route));
  return registered;
}

test("docs/access-review.md covers every registered API route and contract procedure without stale rows", async () => {
  const sections = parseAccessReview(readFileSync(accessReviewPath, "utf8"));
  expect([...sections.keys()]).toEqual(["API host", "Workspace host", "Public site host", "Share host"]);
  const apiEntries = sections.get("API host") ?? [];
  expect(apiEntries.length).toBeGreaterThan(0);

  const api = await createFullApiForReview();
  expect(findRouteMismatches(apiEntries, collectRegisteredRoutes(api))).toEqual({ missing: [], extra: [] });

  const contractPaths = new Set([
    ...workspaceRpcMethods.keys(),
    ...collectContractRoutes(contract, "/rpc").map((r) => r.path),
    ...collectContractRoutes(privateAccountContract).map((r) => r.path),
  ]);
  for (const entry of apiEntries) {
    if (contractPaths.has(entry.path)) continue;
    const method = entry.method === "POST" ? "POST" : "GET";
    expect(api.hasRoute({ method, url: entry.path }), `Missing Fastify route ${entry.method} ${entry.path}`).toBe(
      true,
    );
  }
}, 30_000);

function assertValidTableRows(sections: ReadonlyMap<string, readonly RouteEntry[]>) {
  for (const [section, entries] of sections) {
    const seen = new Set<string>();
    for (const entry of entries) {
      expect(entry.cells, `${section}: ${entry.method} ${entry.path}`).toHaveLength(requiredColumnCount);
      for (const cell of entry.cells) expect(cell.length, `${section}: empty cell`).toBeGreaterThan(0);
      const key = routeKey(entry);
      expect(seen.has(key), `Duplicate row in ${section}: ${key}`).toBe(false);
      seen.add(key);
    }
  }
}

test("docs/access-review.md covers workspace and public site host routes, valid columns, and no secrets", () => {
  const markdown = readFileSync(accessReviewPath, "utf8");
  const sections = parseAccessReview(markdown);
  const workspaceKeys = new Set((sections.get("Workspace host") ?? []).map(routeKey));
  const expectedWorkspaceRoutes = [
    `GET ${APP_ROUTES.signIn}`,
    `GET ${APP_ROUTES.signUp}`,
    `GET ${GOOGLE_SIGN_IN_CALLBACK_PATH}`,
    `POST ${SIGN_IN_SESSION_PATH}`,
    `POST ${SIGN_IN_SESSION_REVERIFY_PATH}`,
    `POST ${SIGN_OUT_PATH}`,
    `POST ${SIGN_OUT_EVERYWHERE_PATH}`,
    `GET ${APP_ROUTES.workspace}`,
    `GET ${APP_ROUTES.preferences}`,
    `GET ${APP_ROUTES.profile}`,
    `GET ${APP_ROUTES.security}`,
    `GET ${APP_ROUTES.billing}`,
    `GET ${ADMIN_PATH}`,
    `GET ${ADMIN_CONFIG_PATH}`,
    `POST ${privateRpcPrefix}/*`,
    `GET ${CONFIG_HISTORY_PATH}`,
    `GET ${READINESS_PATH}`,
    ...collectContractRoutes(operatorConfigContract).map(routeKey),
  ];
  for (const key of expectedWorkspaceRoutes) {
    expect(workspaceKeys.has(key), `Missing Workspace host row for ${key}`).toBe(true);
  }
  const siteKeys = new Set((sections.get("Public site host") ?? []).map(routeKey));
  expect([siteKeys.has(`GET ${APP_ROUTES.home}`), siteKeys.has(`GET ${APP_ROUTES.help}`)]).toEqual([true, true]);
  assertValidTableRows(sections);
  expect(markdown).not.toMatch(/(?:sk_(?:live|test)_|whsec_|BEGIN (?:RSA |EC )?PRIVATE KEY)/u);
  expect(markdown).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/u);
});

test("route mismatch detector catches missing routes and extra undocumented rows", () => {
  const registered = new Set(["GET /healthz", "POST /private/session/exchange"]);
  const docWithDrift: readonly RouteEntry[] = [
    { method: "GET", path: "/healthz", cells: [] },
    { method: "GET", path: "/removed/route", cells: [] },
  ];
  expect(findRouteMismatches(docWithDrift, registered)).toEqual({
    missing: ["POST /private/session/exchange"],
    extra: ["GET /removed/route"],
  });
});
