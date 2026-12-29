import { readFile, rm, writeFile } from "node:fs/promises";
import { publishedSettingsEnvelopeSchema } from "@acme/config";
import { expect, test } from "vitest";
import { createFilePublicSettingsStore } from "./public-settings-store.ts";
import { delivery, setupPublisher } from "./tests/settings-service-fixture.ts";

test("repairing or replaying an older version after the copy is lost delivers the active version", async () => {
  const { filePath, service, operator } = await setupPublisher();
  const publish = (version: number) =>
    service.publish(operator, {
      expectedVersion: version - 1,
      idempotencyKey: `lost-copy-${version}`,
      settings: {
        appName: `Brand ${version}`,
        artifactTypes: [{ key: "slides", label: "Decks", available: true }],
      },
    });
  const publicName = async () => (await createFilePublicSettingsStore(delivery, filePath).read()).settings.appName;
  await publish(1);
  await publish(2);

  await rm(filePath);
  expect(await service.repairDelivery(operator, { targetVersion: 1 })).toEqual({
    status: "delivered",
    targetVersion: 1,
    activeVersion: 2,
    skippedAsStale: true,
  });
  expect(await publicName()).toBe("Brand 2");

  await rm(filePath);
  expect(await publish(1)).toMatchObject({ replayed: true, activeVersion: 2, skippedAsStale: true });
  expect(await publicName()).toBe("Brand 2");
}, 30_000);

test("repairs an invalidated copy from Postgres without duplicating history and refuses a conflicting copy", async () => {
  const { filePath, service, operator } = await setupPublisher();
  await service.publish(operator, {
    expectedVersion: 0,
    idempotencyKey: "repair-history-1",
    settings: { appName: "Published", artifactTypes: [{ key: "slides", label: "Decks", available: true }] },
  });
  await writeFile(filePath, "{invalidated", "utf8");

  expect(await service.repairDelivery(operator, {})).toEqual({
    status: "delivered",
    targetVersion: 1,
    activeVersion: 1,
    skippedAsStale: false,
  });
  const history = await service.getHistory(operator);
  expect([history.activeVersion, history.versions.length, history.audit.length]).toEqual([1, 1, 1]);
  expect((await createFilePublicSettingsStore(delivery, filePath).read()).settings.appName).toBe("Published");

  const forged = {
    ...publishedSettingsEnvelopeSchema.parse(JSON.parse(await readFile(filePath, "utf8"))),
    settings: { appName: "Forged", artifactTypes: [{ key: "slides", label: "Decks", available: true }] },
  };
  await writeFile(filePath, JSON.stringify(forged), "utf8");
  expect(await service.repairDelivery(operator, {})).toMatchObject({
    status: "pending_delivery",
    targetVersion: 1,
  });
  expect((await createFilePublicSettingsStore(delivery, filePath).read()).settings.appName).toBe("Forged");
  expect((await service.getHistory(operator)).versions).toHaveLength(1);
}, 30_000);
