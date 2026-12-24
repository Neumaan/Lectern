import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import config from "./astro.worker.config.mjs";

test("builds the guest renderer in Workers with public assets and no session binding", () => {
  expect(config.adapter?.name).toBe("@astrojs/cloudflare");
  expect(config.publicDir).toBe(fileURLToPath(new URL("./dist/public-site/", import.meta.url)));
  expect(config.session).toBe(false);
});
