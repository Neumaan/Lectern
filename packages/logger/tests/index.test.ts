import { expect, test } from "vitest";
import { createLogger } from "../index.ts";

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
  const parsed = JSON.parse(record) as {
    req: { headers: Record<string, unknown> };
    res: { headers: Record<string, unknown> };
  };
  expect(Object.hasOwn(parsed.req.headers, "authorization")).toBe(false);
  expect(Object.hasOwn(parsed.req.headers, "cookie")).toBe(false);
  expect(Object.hasOwn(parsed.res.headers, "set-cookie")).toBe(false);
  expect(createLogger().bindings()).toEqual({});
});
