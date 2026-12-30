import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BillingSettings } from "@acme/billing";
import type { ConfigActor } from "@acme/authz";
import { defaultLimits, limitsFor } from "@acme/config";
import { tenantIdSchema, userIdSchema } from "@acme/ids";
import { onTestFinished } from "vitest";
import { createMigratedPgliteDatabase } from "../../../../tests/fakes/runtime-config-harness.ts";
import { createFilePublicSettingsStore, initializePublicCopy } from "../public-settings-store.ts";
import { createRuntimeSettingsService } from "../runtime-settings-service.ts";

export const staffTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-0000000000a1");
const userId = userIdSchema.parse("0199f0c0-0000-7000-8000-000000000001");
export const staff = (permissions: ConfigActor["permissions"]): ConfigActor => ({
  kind: "staff",
  tenantId: staffTenantId,
  userId,
  permissions,
});
export const delivery = limitsFor("settingsDelivery", defaultLimits);

/** A published copy in its own folder and a migrated database, both removed when the test ends. */
export async function setupServiceEnv() {
  const folder = await mkdtemp(join(tmpdir(), "slides-svc-"));
  const filePath = join(folder, "public-copy.json");
  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  await initializePublicCopy(
    filePath,
    { appName: "Lectern", artifactTypes: [{ key: "slides", label: "Slides", available: true }] },
    "2026-12-23T10:00:00.000Z",
  );
  const database = await createMigratedPgliteDatabase();
  onTestFinished(() => database.close());
  return { filePath, database };
}

/** A service over a fresh database and file copy, with an operator who may read history and publish. */
export async function setupPublisher(billing?: BillingSettings) {
  const { filePath, database } = await setupServiceEnv();
  const service = createRuntimeSettingsService({
    database,
    billing,
    publicCopy: createFilePublicSettingsStore(delivery, filePath),
  });
  return { filePath, service, operator: staff(["config:history", "config:publish", "config:repair"]) };
}
