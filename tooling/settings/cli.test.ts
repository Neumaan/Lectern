import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const cli = fileURLToPath(new URL("./cli.ts", import.meta.url));

function runInit(env: NodeJS.ProcessEnv) {
  return spawnSync(process.execPath, [cli], { encoding: "utf8", env, timeout: 15_000 });
}

test("the settings command creates the copy once and exits cleanly on a repeat", () => {
  const folder = mkdtempSync(join(tmpdir(), "slides-settings-cli-"));
  const path = join(folder, "public-copy.json");
  try {
    const first = runInit({ APP_ENVIRONMENT: "local", PUBLIC_SETTINGS_COPY_FILE: path });
    expect([first.status, first.stdout.includes('"status":"initialized"')]).toEqual([0, true]);
    const written = readFileSync(path, "utf8");
    const repeat = runInit({
      APP_ENVIRONMENT: "local",
      PUBLIC_SETTINGS_COPY_FILE: path,
      PRODUCT_SETTINGS_JSON: JSON.stringify({
        appName: "Other",
        artifactTypes: [{ key: "x", label: "X", available: true }],
      }),
    });
    expect([repeat.status, repeat.stdout.includes('"status":"already_initialized"')]).toEqual([0, true]);
    expect(readFileSync(path, "utf8")).toBe(written);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}, 30_000);
