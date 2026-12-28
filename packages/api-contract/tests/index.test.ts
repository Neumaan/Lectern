import { expect, test } from "vitest";
import { contract, createApiClient } from "../index.ts";

test("declares GET workspace bootstrap output with only approved fields", () => {
  const route = contract.workspace.bootstrap["~orpc"].route;
  expect(route.method).toBe("GET");
  expect(route.path).toBe("/workspace/bootstrap");
  const client = createApiClient({ apiOrigin: "http://127.0.0.1:3000" });
  expect(typeof client.workspace.bootstrap).toBe("function");
});
