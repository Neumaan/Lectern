import { expect, test } from "vitest";
import { createLogger } from "../index.ts";

function headersOf(record: unknown, key: "req" | "res"): object {
  if (typeof record !== "object" || record === null || !(key in record)) {
    throw new Error(`Expected ${key} field in log line.`);
  }
  const section: unknown = Reflect.get(record, key);
  if (typeof section !== "object" || section === null || !("headers" in section)) {
    throw new Error(`Expected ${key}.headers field in log line.`);
  }
  const headers: unknown = Reflect.get(section, "headers");
  if (typeof headers !== "object" || headers === null) {
    throw new Error(`Expected ${key}.headers object in log line.`);
  }
  return headers;
}

test("redacts credentials while retaining request metadata", () => {
  const chunks: string[] = [];
  const logger = createLogger({ write: (chunk) => chunks.push(chunk) });
  logger.info(
    {
      req: {
        method: "GET",
        headers: { authorization: "test-value", cookie: "test-value", accept: "application/json" },
      },
      res: { headers: { "set-cookie": "test-value" } },
    },
    "request",
  );
  expect(chunks.join("")).toContain('"accept":"application/json"');
  expect(chunks.join("")).toContain('"method":"GET"');
  expect(chunks.join("")).not.toContain("test-value");
  const [record] = chunks.join("").trim().split("\n");
  if (!record) throw new Error("Expected a log line.");
  const parsed: unknown = JSON.parse(record);
  const reqHeaders = headersOf(parsed, "req");
  const resHeaders = headersOf(parsed, "res");
  expect(Object.hasOwn(reqHeaders, "authorization")).toBe(false);
  expect(Object.hasOwn(reqHeaders, "cookie")).toBe(false);
  expect(Object.hasOwn(resHeaders, "set-cookie")).toBe(false);
  expect(createLogger().bindings()).toEqual({});
});
