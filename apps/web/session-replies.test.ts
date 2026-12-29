import { expect, test } from "vitest";
import { z } from "zod";
import { rateLimitedReply, readContractJson } from "./session-replies.ts";

const schema = z.object({ expiresAt: z.string() });
const bytes = (text: string) => new TextEncoder().encode(text);

function createReader() {
  const warnings: string[] = [];
  return { warnings, reader: { api: "session", warn: (message: string) => warnings.push(message) } };
}

test("returns an answer that keeps its contract and reports one that does not", () => {
  const { warnings, reader } = createReader();
  expect(readContractJson(bytes('{"expiresAt":"later"}'), schema, reader)).toEqual({ expiresAt: "later" });
  expect(warnings).toEqual([]);
  expect(readContractJson(bytes("<html>"), schema, reader)).toBeUndefined();
  expect(readContractJson(bytes('{"expiresAt":1}'), schema, reader)).toBeUndefined();
  expect(warnings).toEqual([
    "The session API returned malformed JSON.",
    "The session API returned an unexpected body.",
  ]);
});

test("passes on a rate-limit refusal with its wait, and drops any other body", async () => {
  const { warnings, reader } = createReader();
  const payload = { code: "RATE_LIMITED", message: "Too many requests.", requestId: "req-1" };
  const headers = new Headers({ "retry-after": "30", "x-internal": "hidden" });
  const reply = rateLimitedReply({ status: 429, headers, bytes: bytes(JSON.stringify(payload)) }, reader);
  expect([reply.status, reply.headers.get("retry-after"), reply.headers.get("x-internal")]).toEqual([
    429,
    "30",
    null,
  ]);
  expect(await reply.json()).toEqual(payload);

  const opaque = rateLimitedReply({ status: 429, headers, bytes: bytes("slow down") }, reader);
  expect([opaque.status, opaque.headers.get("retry-after"), await opaque.text()]).toEqual([429, "30", ""]);
  expect(warnings).toEqual(["The session API returned malformed JSON."]);
});
