import { expect, test } from "vitest";
import { z } from "zod";
import { safeFetch } from "../../index.ts";

test("returns CANCELLED immediately when caller signal is already aborted", async () => {
  const controller = new AbortController();
  controller.abort();
  const result = await safeFetch("http://127.0.0.1:1/never", {
    schema: z.object({ ok: z.boolean() }),
    signal: controller.signal,
  });
  expect(result.isErr() ? result.error.code : undefined).toBe("CANCELLED");
});
