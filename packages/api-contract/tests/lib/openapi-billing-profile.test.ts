import { ONBOARDING_MEDIA_TYPE } from "@acme/config";
import { expect, test } from "vitest";
import { generateInternalOpenApiDocument } from "../../index.ts";

function responseContent(doc: Awaited<ReturnType<typeof generateInternalOpenApiDocument>>, path: string) {
  const item = doc.paths[path];
  return JSON.stringify(item);
}

test("keeps private billing overview and orderStatus onboarding fields behind profile=onboarding", async () => {
  const doc = await generateInternalOpenApiDocument();
  const overview = doc.paths["/private/rpc/billing/overview"];
  const orderStatus = doc.paths["/private/rpc/billing/orderStatus"];
  const json = ["post", "responses", "200", "content", "application/json", "schema", "properties", "json"];
  const onboarding = [
    "post",
    "responses",
    "200",
    "content",
    ONBOARDING_MEDIA_TYPE,
    "schema",
    "properties",
    "json",
  ];
  expect(overview).not.toHaveProperty([...json, "properties", "pendingPayment"]);
  expect(overview).toHaveProperty([...onboarding, "properties", "pendingPayment"]);
  expect(orderStatus).not.toHaveProperty([...json, "properties", "checkoutUrl"]);
  expect(orderStatus).toHaveProperty([...onboarding, "properties", "checkoutUrl"]);
  expect(orderStatus).toHaveProperty([...onboarding, "properties", "recordedTerms"]);
  expect(responseContent(doc, "/private/rpc/billing/orderStatus")).toContain("failureReason");
});

test("keeps pending_purchase refusal enum behind profile=onboarding", async () => {
  const doc = await generateInternalOpenApiDocument();
  for (const path of ["/private/rpc/billing/checkout/plan", "/private/rpc/billing/checkout/pack"]) {
    const item = doc.paths[path];
    expect(item).toHaveProperty(["post", "responses", "200", "content", ONBOARDING_MEDIA_TYPE]);
    const serialized = JSON.stringify(item);
    expect(serialized.split("pending_purchase").length - 1).toBe(1);
  }
});
