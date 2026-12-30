import { billingCatalogFor, defaultProductSettings } from "@acme/config";
import { expect, onTestFinished, test } from "vitest";
import { oneTimePrice, startDodo } from "../../../tests/fakes/dodo.ts";
import { setupPublisher, staff } from "./tests/settings-service-fixture.ts";

test("price checks guard publish and rollback without blocking unrelated edits or retries", async () => {
  const fake = await startDodo();
  onTestFinished(fake.close);
  const { service } = await setupPublisher(fake.billing);
  const staffMember = staff(["config:publish", "config:history", "config:rollback"]);
  const billing = billingCatalogFor();
  const [pack] = billing.packs;
  if (!pack) throw new Error("Expected a configured credit pack");
  const settings = { ...defaultProductSettings, billing };
  const first = { expectedVersion: 0, idempotencyKey: "first", settings };
  const rejection = { refusal: { reason: "price_mismatch", offer: pack.label } };
  pack.dodoProductId = "missing";
  await expect(service.publish(staffMember, first)).rejects.toMatchObject(rejection);
  expect((await service.getHistory(staffMember)).activeVersion).toBe(0);
  pack.dodoProductId = pack.key;
  expect((await service.publish(staffMember, first)).resultingVersion).toBe(1);
  fake.products.clear();
  expect((await service.publish(staffMember, first)).replayed).toBe(true);
  settings.appName = "Updated";
  await service.publish(staffMember, { expectedVersion: 1, idempotencyKey: "second", settings });
  expect(fake.requests).toEqual(["missing", pack.key]);
  const third = { expectedVersion: 2, idempotencyKey: "third", settings: defaultProductSettings };
  await service.publish(staffMember, third);
  const review = await service.review(staffMember, { settings: defaultProductSettings });
  expect(review.candidate.billing?.packs[0]?.label).toBe(pack.label);
  const restore = { expectedVersion: 3, sourceVersion: 1, idempotencyKey: "restore", reason: "Restore offer" };
  await expect(service.rollback(staffMember, restore)).rejects.toMatchObject(rejection);
  expect(fake.requests).toEqual(["missing", pack.key, pack.key]);
  fake.products.set(pack.key, oneTimePrice(++pack.usdCents));
  await expect(
    service.publish(staffMember, { expectedVersion: 3, idempotencyKey: "reuse", settings }),
  ).rejects.toMatchObject(rejection);
  expect((await service.getHistory(staffMember)).activeVersion).toBe(3);
}, 30_000);

test("an unreachable Dodo blocks a linked price change but leaves other settings writable", async () => {
  const fake = await startDodo();
  onTestFinished(fake.close);
  const { service, operator: staffMember } = await setupPublisher(fake.billing);
  const billing = billingCatalogFor();
  const [pack] = billing.packs;
  if (!pack) throw new Error("Expected a configured credit pack");
  pack.dodoProductId = pack.key;
  const settings = { ...defaultProductSettings, billing };
  await service.publish(staffMember, { expectedVersion: 0, idempotencyKey: "linked", settings });
  await fake.close();
  const edit = { expectedVersion: 1, idempotencyKey: "edit", settings };
  pack.dodoProductId = "replacement";
  await expect(service.publish(staffMember, edit)).rejects.toMatchObject({
    refusal: { reason: "provider_unavailable" },
  });
  pack.dodoProductId = pack.key;
  settings.appName = "Updated during outage";
  expect((await service.publish(staffMember, edit)).resultingVersion).toBe(2);
  expect((await service.getHistory(staffMember)).versions[0]?.settings.appName).toBe("Updated during outage");
}, 30_000);

test("a check that outlasts its deadline publishes nothing", async () => {
  const fake = await startDodo();
  onTestFinished(fake.close);
  fake.hold.until = Number.POSITIVE_INFINITY;
  const { service, operator: staffMember } = await setupPublisher({
    ...fake.billing,
    catalogCheck: { deadlineMs: 300, maxParallel: 1 },
  });
  const billing = billingCatalogFor();
  for (const pack of billing.packs) pack.dodoProductId = pack.key;
  const change = { expectedVersion: 0, idempotencyKey: "slow", settings: { ...defaultProductSettings, billing } };
  const refusal = { reason: "provider_unavailable" };
  await expect(service.publish(staffMember, change)).rejects.toMatchObject({ refusal });
  expect((await service.getHistory(staffMember)).activeVersion).toBe(0);
  fake.hold.until = 1;
  expect((await service.publish(staffMember, change)).resultingVersion).toBe(1);
}, 30_000);
