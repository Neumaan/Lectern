import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { localStack } from "@acme/local-stack";
import { afterEach, expect, test, vi } from "vitest";
import { childEnv } from "./stack-environment.ts";

afterEach(() => {
  vi.unstubAllEnvs();
});

test("local startup points the API at the default copy without seeding one", () => {
  const folder = mkdtempSync(join(tmpdir(), "slides-stack-no-seed-"));
  try {
    for (const name of ["TMPDIR", "TEMP", "TMP"]) vi.stubEnv(name, folder);
    vi.stubEnv("PUBLIC_SETTINGS_COPY_FILE", undefined);
    vi.stubEnv("PRODUCT_SETTINGS_JSON", undefined);
    const env = childEnv(
      { name: "api" },
      { host: "127.0.0.1", workspaceHost: "workspace.localhost", ports: localStack.ports },
    );
    const expected = join(folder, localStack.publicSettingsCopyName);
    expect(env["PUBLIC_SETTINGS_COPY_FILE"]).toBe(expected);
    expect(existsSync(expected)).toBe(false);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
