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
  SIGN_OUT_EVERYWHERE_PATH,
  SIGN_OUT_PATH,
} from "@acme/config";
import { tenantIdSchema } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { z } from "zod";
import { createMigratedPgliteDatabase } from "../../../tests/fakes/runtime-config-harness.ts";
import { createEventStateSource } from "./event-stream.ts";
import { createApi } from "./index.ts";

type RouteEntry = {
  readonly method: string;
  readonly path: string;
  readonly cells: readonly string[];
};

type ParsedAccessReview = {
  readonly sections: ReadonlyMap<string, readonly RouteEntry[]>;
};

const accessReviewPath = resolve(import.meta.dirname, "../../../docs/access-review.md");
const requiredColumnCount = 9;
const testTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000005");
const fullFastifyMethodSet = new Set([
  "GET",
  "HEAD",
  "TRACE",
  "DELETE",
  "OPTIONS",
  "PATCH",
  "PUT",
  "POST",
  "QUERY",
]);

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/u, "")
    .replace(/\|$/u, "")
    .split("|")
    .map((cell) => cell.trim());
}

function stripBackticks(value: string): string {
  return value.replace(/^`|`$/gu, "");
}

function isRouteTableHeader(cells: readonly string[]): boolean {
  return (
    cells.length === requiredColumnCount &&
    cells[0]?.toLowerCase() === "path" &&
    cells[1]?.toLowerCase() === "method"
  );
}

function parseAccessReview(markdown: string): ParsedAccessReview {
  const sections = new Map<string, RouteEntry[]>();
  let currentSection: string | undefined;
  let inRouteTable = false;
  let sawSeparator = false;

  for (const rawLine of markdown.split(/\r?\n/u)) {
    const line = rawLine.trim();
    const headingMatch = /^###\s+(.+)$/u.exec(line);
    if (headingMatch?.[1] !== undefined) {
      currentSection = headingMatch[1].trim();
      inRouteTable = false;
      sawSeparator = false;
      continue;
    }
    if (!line.startsWith("|")) {
      inRouteTable = false;
      sawSeparator = false;
      continue;
    }
    if (currentSection === undefined) continue;
    const cells = splitTableRow(line);
    if (!inRouteTable) {
      if (isRouteTableHeader(cells)) {
        inRouteTable = true;
        sawSeparator = false;
      }
      continue;
    }
    if (!sawSeparator) {
      sawSeparator = true;
      continue;
    }
    const path = stripBackticks(cells[0] ?? "");
    const methodCell = cells[1] ?? "";
    const methods = methodCell.split(",").map((part) => stripBackticks(part.trim()));
    const entries = sections.get(currentSection) ?? [];
    for (const method of methods) {
      entries.push({ method, path, cells });
    }
    sections.set(currentSection, entries);
  }
  return { sections };
}

const orpcProcedureSchema = z.object({
  "~orpc": z.object({
    route: z.object({
      method: z.string().min(1),
      path: z.string().startsWith("/"),
    }),
  }),
});

function collectContractRoutes(
  router: unknown,
  prefix = "",
  results: Array<{ method: string; path: string }> = [],
): Array<{ method: string; path: string }> {
  if (typeof router !== "object" || router === null) return results;
  for (const [, value] of Object.entries(router)) {
    const parsed = orpcProcedureSchema.safeParse(value);
    if (parsed.success) {
      const { method, path } = parsed.data["~orpc"].route;
      results.push({ method: method.toUpperCase(), path: `${prefix}${path}` });
      continue;
    }
    collectContractRoutes(value, prefix, results);
  }
  return results;
}

/** Parses `api.printRoutes({ commonPrefix: false })` tree lines into `{ method, path }` entries. */
function parseFastifyRouteTree(tree: string): Array<{ method: string; path: string }> {
  const routes: Array<{ method: string; path: string }> = [];
  const prefixByDepth = new Map<number, string>();

  for (const line of tree.split(/\r?\n/u)) {
    const match = /^(.*?)([├└]──)\s+([^\s]+)(?:\s+\(([^)]+)\))?$/u.exec(line);
    if (match === null) continue;
    const indent = match[1] ?? "";
    const segment = match[3] ?? "";
    const methodsText = match[4];
    const depth = Math.floor(indent.length / 4);
    const parent = depth === 0 ? "" : (prefixByDepth.get(depth - 1) ?? "");
    const joiner = segment === "*" && parent.length > 0 && !parent.endsWith("/") ? "/" : "";
    const fullPath = `${parent}${joiner}${segment}`;
    prefixByDepth.set(depth, fullPath);
    for (const key of [...prefixByDepth.keys()]) {
      if (key > depth) prefixByDepth.delete(key);
    }
    if (methodsText === undefined) continue;
    const rawMethods = methodsText.split(",").map((part) => part.trim().toUpperCase());
    if (rawMethods.length === fullFastifyMethodSet.size && rawMethods.every((m) => fullFastifyMethodSet.has(m))) {
      routes.push({ method: "ALL", path: fullPath });
      continue;
    }
    const hasGet = rawMethods.includes("GET");
    for (const method of rawMethods) {
      if (method === "HEAD" && hasGet) continue;
      routes.push({ method, path: fullPath });
    }
  }
  return routes;
}

function routeKey(entry: { method: string; path: string }): string {
  return `${entry.method.toUpperCase()} ${entry.path}`;
}

function findRouteMismatches(
  documented: readonly RouteEntry[],
  registered: ReadonlySet<string>,
): { missing: string[]; extra: string[] } {
  const documentedKeys = new Set(documented.map(routeKey));
  const missing = [...registered].filter((key) => !documentedKeys.has(key)).sort();
  const extra = [...documentedKeys].filter((key) => !registered.has(key)).sort();
  return { missing, extra };
}

test("docs/access-review.md covers every registered API route and contract procedure without stale rows", async () => {
  const markdown = readFileSync(accessReviewPath, "utf8");
  const parsed = parseAccessReview(markdown);
  const apiEntries = parsed.sections.get("API host");
  expect(apiEntries).toBeDefined();

  const database = await createMigratedPgliteDatabase({ useRuntimeRole: true });
  const api = createApi(undefined, {
    database,
    clerkWebhook: {
      tenantId: testTenantId,
      signingSecret: `whsec_${Buffer.from("Synthetic webhook key").toString("base64")}`,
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

  const registered = new Set<string>();
  for (const route of parseFastifyRouteTree(api.printRoutes({ commonPrefix: false }))) {
    registered.add(routeKey(route));
  }
  // Fastify's printRoutes omits POST /private/rpc/* when sibling ALL /private/* exists; verify directly.
  if (api.hasRoute({ method: "POST", url: `${privateRpcPrefix}/*` })) {
    registered.add(`POST ${privateRpcPrefix}/*`);
  }
  for (const [path, method] of workspaceRpcMethods) {
    registered.add(routeKey({ method, path }));
  }
  for (const route of [
    ...collectContractRoutes(contract, "/rpc"),
    ...collectContractRoutes(operatorConfigContract),
    ...collectContractRoutes(privateAccountContract),
  ]) {
    registered.add(routeKey(route));
  }

  const { missing, extra } = findRouteMismatches(apiEntries ?? [], registered);
  expect({ missing, extra }).toEqual({ missing: [], extra: [] });

  // Double-check every non-RPC API host row actually exists on the Fastify instance.
  const contractPaths = new Set([
    ...workspaceRpcMethods.keys(),
    ...collectContractRoutes(contract, "/rpc").map((r) => r.path),
    ...collectContractRoutes(privateAccountContract).map((r) => r.path),
  ]);
  for (const entry of apiEntries ?? []) {
    if (contractPaths.has(entry.path)) continue;
    const probeMethod = entry.method === "ALL" ? "GET" : entry.method;
    expect(
      api.hasRoute({
        method: probeMethod === "POST" ? "POST" : "GET",
        url: entry.path,
      }),
      `Expected Fastify route ${entry.method} ${entry.path} to exist`,
    ).toBe(true);
  }
}, 30_000);

test("docs/access-review.md covers workspace and public site host routes, valid columns, and no secrets", () => {
  const markdown = readFileSync(accessReviewPath, "utf8");
  const parsed = parseAccessReview(markdown);

  const workspaceEntries = parsed.sections.get("Workspace host") ?? [];
  const workspaceKeys = new Set(workspaceEntries.map(routeKey));
  const expectedWorkspaceRoutes = [
    `GET ${APP_ROUTES.signIn}`,
    `GET ${APP_ROUTES.signUp}`,
    `GET ${GOOGLE_SIGN_IN_CALLBACK_PATH}`,
    `POST ${SIGN_IN_SESSION_PATH}`,
    `POST ${SIGN_OUT_PATH}`,
    `POST ${SIGN_OUT_EVERYWHERE_PATH}`,
    `GET ${APP_ROUTES.workspace}`,
    `GET ${APP_ROUTES.preferences}`,
    `GET ${APP_ROUTES.profile}`,
    `GET ${APP_ROUTES.security}`,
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

  const siteEntries = parsed.sections.get("Public site host") ?? [];
  const siteKeys = new Set(siteEntries.map(routeKey));
  expect(siteKeys.has(`GET ${APP_ROUTES.home}`)).toBe(true);
  expect(siteKeys.has(`GET ${APP_ROUTES.help}`)).toBe(true);

  for (const [section, entries] of parsed.sections) {
    const seen = new Set<string>();
    for (const entry of entries) {
      expect(entry.cells, `${section}: ${entry.method} ${entry.path}`).toHaveLength(requiredColumnCount);
      for (const cell of entry.cells) {
        expect(cell.length, `${section}: empty cell in ${entry.method} ${entry.path}`).toBeGreaterThan(0);
      }
      const key = routeKey(entry);
      expect(seen.has(key), `Duplicate row in ${section}: ${key}`).toBe(false);
      seen.add(key);
    }
  }

  // Guard against accidental credentials or personal email addresses in the reviewed document.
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
