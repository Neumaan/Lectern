import { expect, test } from "vitest";
import { contract } from "../../index.ts";

test("declares input-free GET workspace bootstrap route", () => {
  const route = contract.workspace.bootstrap["~orpc"].route;
  expect(route.method).toBe("GET");
  expect(route.path).toBe("/workspace/bootstrap");
  expect(route.summary).toBe("Load public workspace settings");
  expect(route.description).toBe("Returns the configured app display name and available Artifact types.");
  expect(contract.workspace.bootstrap["~orpc"].inputSchema).toBeUndefined();
});
