import { fileURLToPath } from "node:url";
import { defaultLimits, limitsFor } from "@acme/config";
import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

test("builds the guest renderer in Workers with public assets and no session binding", async () => {
  vi.stubEnv("APP_PROFILE", "local");
  const { default: config } = await import("./astro.worker.config.mjs");
  expect(config.adapter?.name).toBe("@astrojs/cloudflare");
  expect(config.publicDir).toBe(fileURLToPath(new URL("./dist/public-site/", import.meta.url)));
  expect(config.session).toBe(false);
});

test("passes the default guest copy, localization and HTTP budget to the Worker build", async () => {
  vi.stubEnv("APP_PROFILE", "local");
  const { default: config } = await import("./astro.worker.config.mjs");
  expect(config.vite?.define).toEqual({
    __GUEST_UNAVAILABLE_PAGE__: '{"lang":"en-US","dir":"ltr","heading":"This link is unavailable"}',
    __SITE_NOT_FOUND_MESSAGE__: '"Page not found. Check the URL or return to the homepage."',
    __SITE_HTTP_BUDGET__: JSON.stringify(limitsFor("http", defaultLimits)),
  });
});
