import { createLogger } from "@acme/logger";
import { expect, test } from "vitest";
import { loadApiStartup } from "../../apps/api/src/api-startup.ts";
import { build, targetEnv } from "./staging-fixture.ts";

test("a hosted API refuses to start without its settings bucket and names each optional protection it lacks", () => {
  const lines: string[] = [];
  const logger = createLogger({ write: (line) => lines.push(line) });
  const env: Record<string, string | undefined> = { ...targetEnv("api"), PORT: "10000", RENDER_GIT_COMMIT: build };
  loadApiStartup(env, logger);
  expect(lines).toEqual([]);
  const unprotected = {
    ...env,
    UPSTASH_API_BASE_URL: undefined,
    UPSTASH_REDIS_REST_TOKEN: undefined,
    CLERK_WEBHOOK_SIGNING_SECRET: undefined,
    WORKSPACE_PROXY_SECRET: undefined,
  };
  loadApiStartup(unprotected, logger);
  expect(lines.map((line): unknown => Reflect.get(JSON.parse(line), "msg"))).toEqual([
    "Rate limiting is not configured. The hosted API runs without it.",
    "The Clerk webhook is not configured. The hosted API runs without it.",
    "The workspace proxy secret is not configured. The hosted API runs without it.",
  ]);
  expect(() => loadApiStartup({ ...env, PUBLIC_SETTINGS_R2_BUCKET: undefined }, logger)).toThrow(
    /PUBLIC_SETTINGS_R2_BUCKET/u,
  );
});
