import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { z } from "zod";

const manifestSchema = z.object({ scripts: z.object({ knip: z.string() }) });
const inlinePrefix = 'node --input-type=module -e "';
const folders: string[] = [];

afterEach(async () => {
  await Promise.all(folders.splice(0).map((folder) => rm(folder, { recursive: true, force: true })));
});

async function knipInlineCode() {
  const manifest = manifestSchema.parse(
    JSON.parse(await readFile(new URL("../../package.json", import.meta.url), "utf8")),
  );
  const script = manifest.scripts.knip;
  expect(script.startsWith(inlinePrefix) && script.endsWith('"')).toBe(true);
  return script.slice(inlinePrefix.length, -1);
}

/** Runs the root `knip` script against a stand-in Knip that reports the environment it received. */
async function knipEnvironment(extra: Record<string, string>) {
  const folder = await mkdtemp(join(tmpdir(), "slides-knip-script-"));
  folders.push(folder);
  await mkdir(join(folder, "node_modules/knip/bin"), { recursive: true });
  await writeFile(
    join(folder, "node_modules/knip/bin/knip.js"),
    "process.stdout.write(JSON.stringify({ args: process.argv.slice(2), raw: process.env.KNIP_DISABLE_RAW_TRANSFER ?? null, profile: process.env.APP_PROFILE ?? null }));\n",
  );
  const base = Object.fromEntries(
    ["PATH", "Path", "SystemRoot"].flatMap((name) =>
      process.env[name] === undefined ? [] : [[name, process.env[name]]],
    ),
  );
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", await knipInlineCode()], {
    cwd: folder,
    env: { ...base, ...extra },
    encoding: "utf8",
    timeout: 10_000,
  });
  return { status: result.status, output: result.stdout };
}

test("pnpm knip disables Oxc raw transfer without a caller-set variable", async () => {
  const result = await knipEnvironment({});
  expect(result.status).toBe(0);
  expect(JSON.parse(result.output)).toEqual({ args: ["--no-progress"], raw: "1", profile: "local" });
});

test("pnpm knip keeps raw transfer disabled and the caller's profile", async () => {
  const result = await knipEnvironment({ KNIP_DISABLE_RAW_TRANSFER: "0", APP_PROFILE: "production" });
  expect(result.status).toBe(0);
  expect(JSON.parse(result.output)).toEqual({ args: ["--no-progress"], raw: "1", profile: "production" });
});
