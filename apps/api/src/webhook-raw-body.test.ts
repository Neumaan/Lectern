import { createHash } from "node:crypto";
import { ValidationFailure } from "@acme/errors";
import Fastify from "fastify";
import { expect, onTestFinished, test } from "vitest";
import { sendSanitizedFastifyError } from "./error-handler.ts";
import { parseRawJsonBody, registerRawJsonPost, sha256Hex } from "./webhook-raw-body.ts";

function createRawJsonApi() {
  const received: string[] = [];
  const api = Fastify();
  api.setErrorHandler((error, request, reply) => sendSanitizedFastifyError(error, request.id, request.log, reply));
  registerRawJsonPost(api, "/hooks/raw", async (rawBody, request, reply) => {
    received.push(rawBody.toString("utf8"));
    return reply.code(202).send({ url: request.url, hash: sha256Hex(rawBody), parsed: parseRawJsonBody(rawBody) });
  });
  api.post("/parsed", (request) => ({ isBuffer: Buffer.isBuffer(request.body), body: request.body }));
  onTestFinished(() => api.close());
  const post = (url: string, payload: string, contentType = "application/json") =>
    api.inject({ method: "POST", url, headers: { "content-type": contentType }, payload });
  return { post, received };
}

test("parses UTF-8 JSON bytes and reports malformed bytes as a body validation failure", () => {
  expect(parseRawJsonBody(Buffer.from('{ "name": "Zoë", "counts": [1, 2] }', "utf8"))).toEqual({
    name: "Zoë",
    counts: [1, 2],
  });
  expect(parseRawJsonBody(Buffer.from("null"))).toBe(null);
  for (const malformed of ["", "{", "not json", '{"a":1} trailing']) {
    expect(() => parseRawJsonBody(Buffer.from(malformed))).toThrow(ValidationFailure);
    expect(() => parseRawJsonBody(Buffer.from(malformed))).toThrow(
      expect.objectContaining({ code: "VALIDATION_ERROR", fields: ["body"] }),
    );
  }
});

test("hashes raw bytes as lowercase SHA-256 hex", () => {
  expect(sha256Hex(Buffer.from(""))).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  expect(sha256Hex(Buffer.from("abc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  expect(sha256Hex(Buffer.from('{"a":1}'))).not.toBe(sha256Hex(Buffer.from('{ "a": 1 }')));
});

test("hands the exact wire bytes to the handler with no-store, and keeps other routes on parsed JSON", async () => {
  const { post, received } = createRawJsonApi();
  const wire = '{\n  "eventId": "evt_raw_1",\n  "data": { "cents": 2400 }\n}';
  const accepted = await post("/hooks/raw?attempt=1", wire);
  expect([accepted.statusCode, accepted.headers["cache-control"]]).toEqual([202, "no-store"]);
  expect(accepted.json()).toEqual({
    url: "/hooks/raw?attempt=1",
    hash: createHash("sha256").update(wire, "utf8").digest("hex"),
    parsed: { eventId: "evt_raw_1", data: { cents: 2400 } },
  });
  expect(received).toEqual([wire]);
  const parsed = await post("/parsed", wire);
  expect([parsed.statusCode, parsed.headers["cache-control"]]).toEqual([200, undefined]);
  expect(parsed.json()).toEqual({ isBuffer: false, body: { eventId: "evt_raw_1", data: { cents: 2400 } } });
});

test("rejects non-JSON bodies before the handler and malformed JSON inside it", async () => {
  const { post, received } = createRawJsonApi();
  const text = await post("/hooks/raw", "eventId=evt_text", "text/plain");
  expect([text.statusCode, text.json()]).toEqual([400, expect.objectContaining({ code: "VALIDATION_ERROR" })]);
  expect(received).toEqual([]);
  const malformed = await post("/hooks/raw", '{"eventId":');
  expect([malformed.statusCode, malformed.json()]).toEqual([
    400,
    expect.objectContaining({ code: "VALIDATION_ERROR" }),
  ]);
  expect(received).toEqual(['{"eventId":']);
});
