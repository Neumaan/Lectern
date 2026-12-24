import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { workerRoot } from "./prepare-worker.mjs";

test("keeps the generated Cloudflare project under the site build output", () => {
  expect(fileURLToPath(workerRoot)).toBe(fileURLToPath(new URL("./dist/worker-project/", import.meta.url)));
});
