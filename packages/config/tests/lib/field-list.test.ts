import { z } from "zod";
import { expect, test } from "vitest";
import { zodFieldList } from "../../index.ts";

test("names each failing field once, by dotted path, in issue order", () => {
  const schema = z.object({
    b: z.string().min(5).regex(/^x/u),
    a: z.object({ c: z.number() }),
  });
  const result = schema.safeParse({ b: "y", a: { c: "secret-value" } });
  expect(result.success || zodFieldList(result.error)).toBe("b, a.c");
});
