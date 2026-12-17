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
});
