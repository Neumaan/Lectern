import { expect, onTestFinished, test } from "vitest";
import { createMigratedPgliteDatabase } from "../../../../tests/fakes/runtime-config-harness.ts";
import {
  getCreationGuidance,
  getUnfinishedBrief,
  saveCreationGuidance,
  saveUnfinishedBrief,
} from "../../index.ts";

const now = new Date("2027-01-02T08:00:00.000Z");
const lifetimeMs = 604_800_000;
const expiresAt = "2027-01-09T08:00:00.000Z";

async function setup() {
  const database = await createMigratedPgliteDatabase({ useRuntimeRole: true });
  onTestFinished(async () => {
    await database.close();
  });
  const owner = await database.provisionAccount({
    provider: "clerk",
    subject: "user_brief_owner",
    settings: {},
    now,
  });
  const other = await database.provisionAccount({
    provider: "clerk",
    subject: "user_brief_other",
    settings: {},
    now,
  });
  const save = (text: string, expectedVersion: number | null = null) =>
    database.withTenant(owner.tenantId, (tx) =>
      saveUnfinishedBrief(tx, owner.userId, { text, expectedVersion, now, lifetimeMs, maxLength: 100 }),
    );
  const read = (at = now) => database.withTenant(owner.tenantId, (tx) => getUnfinishedBrief(tx, owner.userId, at));
  return { database, owner, other, save, read };
}

test("recovers one saved brief across transactions and refuses both kinds of stale tab writes", async () => {
  const env = await setup();
  expect(await env.read()).toBeNull();
  expect(await env.save("A product launch")).toEqual({
    status: "saved",
    brief: { text: "A product launch", version: 1, expiresAt },
  });
  expect(await env.read()).toEqual({ text: "A product launch", version: 1, expiresAt });
  expect(await env.save("Another tab")).toEqual({
    status: "conflict",
    brief: { text: "A product launch", version: 1, expiresAt },
  });
  const updated = await env.save("A refined launch", 1);
  expect(updated.status).toBe("saved");
  expect(updated.brief?.text).toBe("A refined launch");
  expect(updated.brief?.version).toBeGreaterThan(1);
  expect(await env.save("A stale launch", 1)).toEqual({ status: "conflict", brief: updated.brief });
  expect(
    await env.database.withTenant(env.owner.tenantId, (tx) =>
      tx.execute("SELECT text FROM app.unfinished_briefs"),
    ),
  ).toEqual([{ text: "A refined launch" }]);
}, 30_000);

test("deletes an expired brief exactly at expiry and never reuses its version", async () => {
  const env = await setup();
  await env.save("Expires");
  expect(await env.read(new Date(expiresAt))).toBeNull();
  expect(
    await env.database.withTenant(env.owner.tenantId, (tx) =>
      tx.execute("SELECT text FROM app.unfinished_briefs"),
    ),
  ).toEqual([]);
  const replacement = await env.save("Replacement");
  expect(replacement.status).toBe("saved");
  expect(replacement.brief?.version).toBeGreaterThan(1);
  expect(await env.save("Old tab", 1)).toEqual({ status: "conflict", brief: replacement.brief });
}, 30_000);

test("isolates brief reads and writes under the application role and enforces length", async () => {
  const env = await setup();
  await env.save("Private account work");
  expect(
    await env.database.withTenant(env.other.tenantId, (tx) => getUnfinishedBrief(tx, env.owner.userId, now)),
  ).toBeNull();
  expect(
    await env.database.withTenant(env.other.tenantId, (tx) =>
      tx.execute("SELECT text FROM app.unfinished_briefs"),
    ),
  ).toEqual([]);
  await expect(
    env.database.withTenant(env.other.tenantId, (tx) =>
      saveUnfinishedBrief(tx, env.owner.userId, {
        text: "Forbidden",
        expectedVersion: null,
        now,
        lifetimeMs,
        maxLength: 100,
      }),
    ),
  ).rejects.toThrow("row-level security");
  await expect(env.save("x".repeat(101), 1)).rejects.toThrow();
  expect((await env.read())?.text).toBe("Private account work");
}, 30_000);

test("persists dismissal and reopening of guidance separately for each account", async () => {
  const { database, owner, other } = await setup();
  expect(await database.withTenant(owner.tenantId, (tx) => getCreationGuidance(tx, owner.userId))).toBe(false);
  await database.withTenant(owner.tenantId, (tx) => saveCreationGuidance(tx, owner.userId, true));
  expect(await database.withTenant(owner.tenantId, (tx) => getCreationGuidance(tx, owner.userId))).toBe(true);
  expect(await database.withTenant(other.tenantId, (tx) => getCreationGuidance(tx, other.userId))).toBe(false);
  await database.withTenant(owner.tenantId, (tx) => saveCreationGuidance(tx, owner.userId, false));
  expect(await database.withTenant(owner.tenantId, (tx) => getCreationGuidance(tx, owner.userId))).toBe(false);
}, 30_000);
