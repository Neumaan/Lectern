import { configErrorPayloadSchema } from "@acme/api-contract";
import { CONFIG_BILLING_ACCEPT } from "@acme/config";
import Fastify from "fastify";
import { expect, onTestFinished, test } from "vitest";
import { CatalogRefusedError } from "./catalog-refusal.ts";
import { sendSanitizedFastifyError } from "./error-handler.ts";

async function answer(error: Error, accept: string) {
  const api = Fastify({ genReqId: () => "req-refused" });
  onTestFinished(() => api.close());
  api.setErrorHandler((failure, request, reply) =>
    sendSanitizedFastifyError(failure, request.id, request.log, reply),
  );
  api.get("/", () => {
    throw error;
  });
  const reply = await api.inject({ url: "/", headers: { accept } });
  return { status: reply.statusCode, body: reply.json<unknown>(), type: reply.headers["content-type"] };
}

test("adds the refusal for a page that accepts it and keeps the generic error for every other caller", async () => {
  const outage = new CatalogRefusedError({ reason: "provider_unavailable" });
  const generic = {
    code: "SERVICE_UNAVAILABLE",
    message: "This service is temporarily unavailable. Try again.",
    requestId: "req-refused",
  };
  const plain = await answer(outage, "application/json");
  expect(plain.status).toBe(503);
  expect(plain.body).toEqual(generic);
  expect(plain.type).toContain("application/json; charset");
  const detailed = await answer(outage, CONFIG_BILLING_ACCEPT);
  expect(detailed.status).toBe(503);
  expect(detailed.type).toMatch(/^application\/json; profile="?billing"?;/u);
  expect(detailed.body).toEqual({ ...generic, catalogRefusal: { reason: "provider_unavailable" } });
  expect(configErrorPayloadSchema.parse(detailed.body)).toEqual(detailed.body);
});

test("leaves an unrelated failure generic for a page that accepts refusals", async () => {
  expect((await answer(new Error("private detail"), CONFIG_BILLING_ACCEPT)).body).toEqual({
    code: "INTERNAL_ERROR",
    message: "Something went wrong. Try again.",
    requestId: "req-refused",
  });
});
