import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "astro";
import { expect, test, vi } from "vitest";

test("the build rejects an invalid workspace link", async () => {
  const output = await mkdtemp(join(tmpdir(), "slides-site-invalid-"));
  vi.stubEnv("PUBLIC_WORKSPACE_URL", "invalid-workspace-url");
  try {
    await expect(
      build({ root: import.meta.dirname, outDir: output, logLevel: "silent" }),
    ).rejects.toThrow("PUBLIC_WORKSPACE_URL");
  } finally {
    vi.unstubAllEnvs();
    await rm(output, { recursive: true, force: true });
  }
}, 60_000);
