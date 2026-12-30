import { safeFetch } from "@acme/http";
import { expect, onTestFinished, test } from "vitest";
import { startDodo } from "./dodo.ts";

test("local products require the fixture credential", async () => {
  const fake = await startDodo();
  onTestFinished(fake.close);
  const { apiBaseUrl, ...budget } = fake.options;
  const result = await safeFetch(`${apiBaseUrl}/products/small`, { ...budget, raw: true, observe: true });
  expect(result.unwrap().status).toBe(401);
});
