import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "astro";
import { expect, test, vi } from "vitest";

test("the build rejects an invalid workspace link", async () => {
  const fixture = await mkdtemp(join(tmpdir(), "slides-site-invalid-"));
  const config = {
    root: import.meta.dirname,
    outDir: join(fixture, "dist"),
    cacheDir: join(fixture, "astro-cache"),
    vite: { cacheDir: join(fixture, "vite-cache") },
  };
  vi.stubEnv("PUBLIC_WORKSPACE_URL", "invalid-workspace-url");
  try {
    await expect(build({ ...config, logLevel: "silent" })).rejects.toThrow("PUBLIC_WORKSPACE_URL");
  } finally {
    vi.unstubAllEnvs();
    await rm(fixture, { recursive: true, force: true });
  }
}, 60_000);
