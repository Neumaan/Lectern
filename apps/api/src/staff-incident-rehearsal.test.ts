import { privateSessionPath } from "@acme/api-contract";
import { rateLimitsFor } from "@acme/config";
import type { UserId } from "@acme/ids";
import { expect, test } from "vitest";
import {
  baseConfigSettings,
  createConfigTestHarness,
  publishConfig,
  staffClerk,
  type ConfigTestHarness,
} from "./tests/config-routes-harness.ts";

function readAudit(harness: ConfigTestHarness, suspect: UserId) {
  return harness.withOperations(async (tx) => ({
    grants: await tx.execute("SELECT permission FROM app.staff_grants WHERE user_id = $1", [suspect]),
    grantAudit: await tx.execute(
      "SELECT permission, action, reason, user_id FROM app.staff_grant_audit WHERE user_id = $1 ORDER BY changed_at, permission",
      [suspect],
    ),
    configAudit: await tx.execute(
      "SELECT action, actor_id, source_version::int, resulting_version::int FROM app.config_audit ORDER BY resulting_version",
    ),
  }));
}

async function publishRehearsalVersions(harness: ConfigTestHarness, token: string) {
  const initial = await publishConfig(harness, token, {
    expectedVersion: 0,
    idempotencyKey: "incident-initial",
    settings: baseConfigSettings,
  });
  expect(initial.json()).toMatchObject({ status: "delivered", resultingVersion: 1 });

  const affected = await publishConfig(harness, token, {
    expectedVersion: 1,
    idempotencyKey: "incident-change",
    reason: "Synthetic rate limit change",
    settings: {
      ...baseConfigSettings,
      appName: "IncidentRehearsal",
      rateLimits: { staffCommandsPerMinute: rateLimitsFor({}).staffCommandsPerMinute + 1 },
    },
  });
  expect(affected.json()).toMatchObject({ status: "delivered", resultingVersion: 2 });
}

async function contain(harness: ConfigTestHarness, suspect: ReturnType<typeof staffClerk>, userId: UserId) {
  harness.setAgeSeconds(1);
  await harness.revoke(userId, "config:history", "config:publish");
  const read = { method: "GET", url: "/internal/config/history", token: suspect.workspaceToken } as const;
  const denied = await harness.send(read);
  expect([denied.statusCode, denied.body]).toEqual([404, (await harness.missing(read)).body]);
  await suspect.provider.revoke(suspect.sessionId);
  const replayed = await harness.send({ ...read, url: privateSessionPath });
  expect([replayed.statusCode, replayed.json()]).toEqual([
    401,
    { code: "UNAUTHORIZED", message: "Authentication required." },
  ]);
}

test("compromised staff tabletop revokes access, records the audit and restores the previous settings", async () => {
  const suspect = staffClerk("incidentsuspect");
  const responder = staffClerk("incidentresponder");
  const harness = await createConfigTestHarness(suspect, responder);
  const suspectId = await harness.signIn(suspect);
  const responderId = await harness.signIn(responder);
  await harness.grant(suspectId, "config:history", "config:publish");
  await harness.grant(responderId, "config:history", "config:rollback");
  await publishRehearsalVersions(harness, suspect.workspaceToken);
  await contain(harness, suspect, suspectId);

  const rollback = await harness.send({
    method: "POST",
    url: "/internal/config/rollback",
    token: responder.workspaceToken,
    payload: { expectedVersion: 2, sourceVersion: 1, idempotencyKey: "incident-rollback", reason: "Containment" },
  });
  expect(rollback.json()).toMatchObject({ status: "delivered", resultingVersion: 3, sourceVersion: 1 });
  expect((await harness.api.inject("/rpc/workspace/bootstrap")).json()).toMatchObject({
    json: { appName: baseConfigSettings.appName },
  });
  const audit = await readAudit(harness, suspectId);
  expect(audit.grants).toEqual([]);
  expect(audit.grantAudit).toEqual(
    ["grant", "revoke"].flatMap((action) =>
      ["config:history", "config:publish"].map((permission) => ({
        action,
        permission,
        reason: "Config route test",
        user_id: suspectId,
      })),
    ),
  );
  expect(audit.configAudit).toEqual([
    { action: "publish", actor_id: suspectId, resulting_version: 1, source_version: null },
    { action: "publish", actor_id: suspectId, resulting_version: 2, source_version: null },
    { action: "rollback", actor_id: responderId, resulting_version: 3, source_version: 1 },
  ]);
}, 30_000);
