import { expect, test } from "vitest";
import { createFilePublicSettingsStore } from "../public-settings-store.ts";
import { delivery, setupPublisher, staff, staffTenantId } from "./settings-service-fixture.ts";

test("builds a staff actor and a publisher over an initialized copy with no published version", async () => {
  expect(staff(["config:history"])).toMatchObject({
    kind: "staff",
    tenantId: staffTenantId,
    permissions: ["config:history"],
  });
  const { filePath, service, operator } = await setupPublisher();
  expect(operator.permissions).toEqual(["config:history", "config:publish", "config:repair"]);
  expect((await createFilePublicSettingsStore(delivery, filePath).read()).settings.appName).toBe("Lectern");
  expect((await service.getHistory(operator)).versions).toEqual([]);
}, 30_000);
