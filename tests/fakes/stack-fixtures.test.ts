import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { allocateStackPorts, httpReady, removeStackWorkspace, stackWorkspace } from "./stack-fixtures.ts";

test("creates and removes temporary stack workspaces and allocates free ports", async () => {
  const script = httpReady("/healthz");
  const dir = stackWorkspace({ site: script, web: script, api: script });
  expect(existsSync(join(dir, "apps/api/dist/index.mjs"))).toBe(true);
  const ports = await allocateStackPorts();
  expect(ports.site).toBeGreaterThan(0);
  expect(ports.web).toBeGreaterThan(0);
  expect(ports.api).toBeGreaterThan(0);
  removeStackWorkspace(dir);
  expect(existsSync(dir)).toBe(false);
});
