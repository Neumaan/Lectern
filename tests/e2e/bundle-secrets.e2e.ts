import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { scanBundles } from "../playwright/bundle-secrets.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const wrangler = join(root, "node_modules/wrangler/bin/wrangler.js");
/** The Worker definitions the staging deploy passes to `wrangler deploy`. */
const workers = {
  site: "apps/site/wrangler.jsonc",
  workspace: "apps/web/wrangler.jsonc",
  keepAwake: "apps/site/src/keep-awake/wrangler.jsonc",
};

/** Bundles a Worker exactly as the deploy does, without uploading it. */
function bundleWorker(config: string, outdir: string) {
  const args = [wrangler, "deploy", "--config", config, "--dry-run", "--outdir", outdir];
  const env = { ...process.env, WRANGLER_HIDE_BANNER: "true", WRANGLER_SEND_METRICS: "false" };
  const result = spawnSync(process.execPath, args, { cwd: root, encoding: "utf8", timeout: 120_000, env });
  expect(result.status, `${config} bundle failed:\n${result.stderr}`).toBe(0);
}

test("the built workspace, site and Worker bundles carry no server-only name or secret", () => {
  test.setTimeout(240_000);
  const bundles = mkdtempSync(join(tmpdir(), "lectern-worker-bundles-"));
  try {
    for (const [name, config] of Object.entries(workers)) bundleWorker(config, join(bundles, name));
    const builds = scanBundles([join(root, "apps/web/dist"), join(root, "apps/site/dist")], root);
    const deployed = scanBundles([bundles], bundles);
    expect(builds.scanned).toContain("apps/web/dist/sign-in.html");
    expect(builds.scanned).toContain("apps/site/dist/public-site/index.html");
    expect(deployed.scanned.filter((file) => file.endsWith("/worker.js"))).toEqual([
      "keepAwake/worker.js",
      "site/worker.js",
      "workspace/worker.js",
    ]);
    expect([...builds.findings, ...deployed.findings]).toEqual([]);
  } finally {
    rmSync(bundles, { recursive: true, force: true });
  }
});
