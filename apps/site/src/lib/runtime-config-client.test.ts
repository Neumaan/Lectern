import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("runtime-config-client exposes refreshRuntimeConfig using shared helpers", () => {
  const source = readFileSync(new URL("./runtime-config-client.ts", import.meta.url), "utf8");
  expect(source).toContain("export async function refreshRuntimeConfig");
  expect(source).toContain("readRuntimeSettings");
  expect(source).toContain("applyBranding");
  expect(source).toContain("applyDocumentTitle");
});
