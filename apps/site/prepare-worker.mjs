import { mkdir, writeFile } from "node:fs/promises";

export const workerRoot = new URL("./dist/worker-project/", import.meta.url);

if (import.meta.main) {
  await mkdir(workerRoot, { recursive: true });
  await writeFile(
    new URL("cloudflare.config.ts", workerRoot),
    'export { default } from "../../cloudflare.config.ts";\n',
  );
}
