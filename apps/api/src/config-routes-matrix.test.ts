import { staffPermissions, type ConfigPermission } from "@acme/authz";
import { expect, test } from "vitest";
import {
  baseConfigSettings as base,
  createConfigTestHarness,
  maxFactorAge,
  publishConfig as publish,
  staffClerk,
  type ConfigTestHarness,
} from "./tests/config-routes-harness.ts";

type RouteSpec = {
  name: string;
  method: "GET" | "POST";
  url: string;
  permission: ConfigPermission;
  recent: boolean;
  body: (v: number) => Record<string, unknown> | undefined;
};

const routeSpecs: readonly RouteSpec[] = [
  {
    name: "history",
    method: "GET",
    url: "/internal/config/history",
    permission: "config:history",
    recent: false,
    body: () => undefined,
  },
  {
    name: "review",
    method: "POST",
    url: "/internal/config/review",
    permission: "config:publish",
    // A review changes nothing, so an older second factor is enough.
    recent: false,
    body: () => ({ settings: base }),
  },
  {
    name: "publish",
    method: "POST",
    url: "/internal/config/publish",
    permission: "config:publish",
    recent: true,
    body: (v) => ({ expectedVersion: v, idempotencyKey: `pub-${v}`, settings: base }),
  },
  {
    name: "rollback",
    method: "POST",
    url: "/internal/config/rollback",
    permission: "config:rollback",
    recent: true,
    body: (v) => ({ expectedVersion: v, sourceVersion: 1, idempotencyKey: `rb-${v}`, reason: "Matrix" }),
  },
  {
    name: "repair-delivery",
    method: "POST",
    url: "/internal/config/repair-delivery",
    permission: "config:repair",
    recent: true,
    body: () => ({}),
  },
];

type MatrixContext = {
  h: ConfigTestHarness;
  ungranted: ReturnType<typeof staffClerk>;
  missingFactor: ReturnType<typeof staffClerk>;
  holders: ReadonlyArray<{ permission: ConfigPermission; session: ReturnType<typeof staffClerk> }>;
};

async function checkHolders(ctx: MatrixContext, route: RouteSpec, missingBody: string, version: number) {
  let next = version;
  for (const holder of ctx.holders) {
    ctx.h.setAgeSeconds(0);
    const res = await ctx.h.send({
      method: route.method,
      url: route.url,
      token: holder.session.workspaceToken,
      payload: route.body(next),
    });
    const ok = holder.permission === route.permission;
    expect([route.name, holder.permission, res.statusCode, ok ? res.headers["cache-control"] : res.body]).toEqual([
      route.name,
      holder.permission,
      ok ? 200 : 404,
      ok ? "no-store" : missingBody,
    ]);
    if (ok && (route.name === "publish" || route.name === "rollback")) next += 1;
  }
  return next;
}

async function checkFactorWindow(
  ctx: MatrixContext,
  route: RouteSpec,
  payload: Record<string, unknown> | undefined,
) {
  const send = (token: string, requestId: string) =>
    ctx.h.send({ method: route.method, url: route.url, token, payload, requestId });
  const noFactor = await send(ctx.missingFactor.workspaceToken, `nf-${route.name}`);
  expect(noFactor.statusCode).toBe(403);
  expect(noFactor.json()).toMatchObject({ code: "REVERIFICATION_REQUIRED", requestId: `nf-${route.name}` });
  const permitted = ctx.holders.find((entry) => entry.permission === route.permission);
  if (!permitted) throw new Error(`Missing holder for ${route.permission}`);
  ctx.h.setAgeSeconds(maxFactorAge + 1);
  const stale = await send(permitted.session.workspaceToken, `st-${route.name}`);
  expect([route.name, stale.statusCode, stale.headers["cache-control"]]).toEqual([
    route.name,
    route.recent ? 403 : 200,
    "no-store",
  ]);
  if (route.recent) {
    expect(stale.json()).toMatchObject({ code: "REVERIFICATION_REQUIRED", requestId: `st-${route.name}` });
  }
}

async function verifyRoute(ctx: MatrixContext, route: RouteSpec, version: number) {
  const baseReq = {
    method: route.method,
    url: route.url,
    token: ctx.ungranted.workspaceToken,
    payload: route.body(version),
  };
  const [missing, none] = [await ctx.h.missing(baseReq), await ctx.h.send(baseReq)];
  expect([route.name, "none", none.statusCode, none.body, none.headers["cache-control"]]).toEqual([
    route.name,
    "none",
    404,
    missing.body,
    missing.headers["cache-control"],
  ]);
  const next = await checkHolders(ctx, route, missing.body, version);
  await checkFactorWindow(ctx, route, route.body(next));
  return next;
}

test("enforces single-permission grants and the second-factor window on all five config routes", async () => {
  const [seeder, ungranted, missingFactor] = [
    staffClerk("seeder"),
    staffClerk("none"),
    staffClerk("nofactor", -1),
  ];
  const holders = staffPermissions.map((permission, index) => ({
    permission,
    session: staffClerk(`perm${index}`),
  }));
  const h = await createConfigTestHarness(seeder, ungranted, missingFactor, ...holders.map((e) => e.session));
  await h.grant(await h.signIn(seeder), "config:publish");
  await h.signIn(ungranted);
  await h.grant(await h.signIn(missingFactor), ...staffPermissions);
  for (const holder of holders) await h.grant(await h.signIn(holder.session), holder.permission);
  expect(
    (await publish(h, seeder.workspaceToken, { expectedVersion: 0, idempotencyKey: "seed-v1", settings: base }))
      .statusCode,
  ).toBe(200);
  let version = 1;
  for (const route of routeSpecs) {
    version = await verifyRoute({ h, ungranted, missingFactor, holders }, route, version);
  }
}, 60_000);
