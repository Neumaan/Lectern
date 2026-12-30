import { billingCatalogFor, defaultProductSettings } from "@acme/config";
import { expect, onTestFinished, test } from "vitest";
import { startDodo } from "../../../tests/fakes/dodo.ts";
import { setupPublisher, staff } from "./tests/settings-service-fixture.ts";

test("price checks guard publish and rollback without blocking unrelated edits or retries", async () => {
  const fake = await startDodo();
  onTestFinished(fake.close);
  const { service } = await setupPublisher(fake.options);
  const operator = staff(["config:publish", "config:history", "config:rollback"]);
  const billing = billingCatalogFor();
  const [pack] = billing.packs;
  if (!pack) throw new Error("Expected a configured credit pack");
  const settings = { ...defaultProductSettings, billing };
  const first = { expectedVersion: 0, idempotencyKey: "first", settings };
  const rejection = { issues: [{ path: "billing", message: pack.label }] };
  pack.dodoProductId = "missing";
  await expect(service.publish(operator, first)).rejects.toMatchObject(rejection);
  expect((await service.getHistory(operator)).activeVersion).toBe(0);
  pack.dodoProductId = pack.key;
  expect((await service.publish(operator, first)).resultingVersion).toBe(1);
  fake.products.clear();
  expect((await service.publish(operator, first)).replayed).toBe(true);
  settings.appName = "Updated";
  await service.publish(operator, { expectedVersion: 1, idempotencyKey: "second", settings });
  expect(fake.requests).toEqual(["missing", pack.key]);
  const third = { expectedVersion: 2, idempotencyKey: "third", settings: defaultProductSettings };
  await service.publish(operator, third);
  const review = await service.review(operator, { settings: defaultProductSettings });
  expect(review.candidate.billing?.packs[0]?.label).toBe(pack.label);
  const restore = { expectedVersion: 3, sourceVersion: 1, idempotencyKey: "restore", reason: "Restore offer" };
  await expect(service.rollback(operator, restore)).rejects.toMatchObject(rejection);
  expect(fake.requests).toEqual(["missing", pack.key, pack.key]);
  fake.products.set(pack.key, {
    type: "one_time_price",
    price: ++pack.usdCents,
    currency: "USD",
    tax_inclusive: false,
  });
  await expect(
    service.publish(operator, { expectedVersion: 3, idempotencyKey: "reuse", settings }),
  ).rejects.toMatchObject(rejection);
  expect((await service.getHistory(operator)).activeVersion).toBe(3);
}, 30_000);

test("an unreachable Dodo blocks a linked price change but leaves other settings writable", async () => {
  const fake = await startDodo();
  onTestFinished(fake.close);
  const { service, operator } = await setupPublisher(fake.options);
  const billing = billingCatalogFor();
  const [pack] = billing.packs;
  if (!pack) throw new Error("Expected a configured credit pack");
  pack.dodoProductId = pack.key;
  const settings = { ...defaultProductSettings, billing };
  await service.publish(operator, { expectedVersion: 0, idempotencyKey: "linked", settings });
  await fake.close();
  const edit = { expectedVersion: 1, idempotencyKey: "edit", settings };
  pack.dodoProductId = "replacement";
  await expect(service.publish(operator, edit)).rejects.toMatchObject({
    issues: [{ path: "billing", message: pack.label }],
  });
  pack.dodoProductId = pack.key;
  settings.appName = "Updated during outage";
  expect((await service.publish(operator, edit)).resultingVersion).toBe(2);
  expect((await service.getHistory(operator)).versions[0]?.settings.appName).toBe("Updated during outage");
}, 30_000);
