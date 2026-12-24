import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

test("rejects a guest hostname that would overlap the public site", async () => {
  vi.stubEnv("APP_PROFILE", "local");
  vi.stubEnv("APP_ENVIRONMENT", "local");
  vi.stubEnv("PUBLIC_SITE_ORIGIN", "http://127.0.0.1:4321");
  vi.stubEnv("PUBLIC_SHARE_ORIGIN", "http://127.0.0.1:4321");
  await expect(import("./cloudflare.config.ts")).rejects.toThrow("PUBLIC_SHARE_ORIGIN must use a separate host");
});
