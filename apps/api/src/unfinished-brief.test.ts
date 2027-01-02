import { privateAccessErrors } from "@acme/api-contract";
import { defaultProductSettings } from "@acme/config";
import { expect, test } from "vitest";
import { clerkFixture } from "../../../tests/fakes/clerk.ts";
import { createTwoAccountRpcApi, injectPrivateRpc } from "./tests/helpers.ts";
import { seedBriefSubscriber } from "./tests/brief-subscriber.ts";

const origin = "https://app.example.test";
const path = "/private/rpc/account/brief";

async function setup() {
  const first = clerkFixture(origin);
  const second = clerkFixture(origin, "active", "briefsecond", "user_brief_second");
  const env = await createTwoAccountRpcApi({ origin, first, second, productSettings: defaultProductSettings });
  await seedBriefSubscriber(env.database, env.firstAccount.tenantId);
  const call = (procedure: "get" | "save" | "guidance", input?: object, token = first.workspaceToken) =>
    injectPrivateRpc(env.api, { url: `${path}/${procedure}`, token, input });
  return { ...env, first, second, call };
}

test("authenticates brief access and rejects forged tenant and invalid version inputs", async () => {
  const env = await setup();
  const anonymous = await injectPrivateRpc(env.api, { url: `${path}/get` });
  expect([anonymous.statusCode, anonymous.json()]).toEqual([401, privateAccessErrors.unauthorized]);
  expect((await env.call("get", { tenantId: env.secondAccount.tenantId })).statusCode).toBe(400);
  expect((await env.call("save", { text: "Brief", expectedVersion: -1 })).statusCode).toBe(400);
  expect((await env.call("save", { text: "x".repeat(20_001), expectedVersion: null })).statusCode).toBe(400);
  expect(
    await env.database.withTenant(env.firstAccount.tenantId, (tx) =>
      tx.execute("SELECT text FROM app.unfinished_briefs"),
    ),
  ).toEqual([]);
}, 30_000);

test("recovers a saved brief for its account and reports competing saves without overwriting", async () => {
  const env = await setup();
  const first = await env.call("save", { text: "An investor presentation", expectedVersion: null });
  expect(first.statusCode).toBe(200);
  expect(first.json()).toMatchObject({
    json: { status: "saved", brief: { text: "An investor presentation", version: 1 } },
  });
  const recovered = await env.call("get");
  expect([recovered.statusCode, recovered.headers["cache-control"]]).toEqual([200, "no-store"]);
  expect(recovered.json()).toMatchObject({
    json: {
      brief: { text: "An investor presentation", version: 1 },
      policy: { briefLifetimeMs: 604_800_000, briefMaxLength: 20_000, briefSaveIntervalMs: 3_000 },
      guidanceDismissed: false,
    },
  });
  expect((await env.call("get", {}, env.second.workspaceToken)).json()).toMatchObject({ json: { brief: null } });
  const conflict = await env.call("save", { text: "Another tab", expectedVersion: null });
  expect(conflict.json()).toMatchObject({
    json: { status: "conflict", brief: { text: "An investor presentation", version: 1 } },
  });
  expect(
    await env.database.withTenant(env.firstAccount.tenantId, (tx) =>
      tx.execute("SELECT text FROM app.unfinished_briefs"),
    ),
  ).toEqual([{ text: "An investor presentation" }]);
}, 30_000);

test("recovers dismissed hints in later requests and lets the account reopen them", async () => {
  const env = await setup();
  expect((await env.call("guidance", { dismissed: true })).json()).toEqual({ json: { dismissed: true } });
  expect((await env.call("get")).json()).toMatchObject({ json: { guidanceDismissed: true } });
  expect((await env.call("get", {}, env.second.workspaceToken)).json()).toMatchObject({
    json: { guidanceDismissed: false },
  });
  expect((await env.call("guidance", { dismissed: false })).json()).toEqual({ json: { dismissed: false } });
  expect(
    await env.database.withTenant(env.firstAccount.tenantId, (tx) =>
      tx.execute("SELECT dismissed FROM app.creation_guidance"),
    ),
  ).toEqual([{ dismissed: false }]);
}, 30_000);

test("owners without paid access can view an unfinished brief but cannot save new work", async () => {
  const env = await setup();
  expect((await env.call("get", {}, env.second.workspaceToken)).statusCode).toBe(200);
  const denied = await env.call("save", { text: "Unpaid work", expectedVersion: null }, env.second.workspaceToken);
  expect(denied.statusCode).toBe(403);
  expect(
    await env.database.withTenant(env.secondAccount.tenantId, (tx) =>
      tx.execute("SELECT text FROM app.unfinished_briefs"),
    ),
  ).toEqual([]);
}, 30_000);
