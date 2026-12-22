import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export const httpReady = (route = "/", extra = "") => `import { createServer } from "node:http";
const flag = process.argv.indexOf("--port");
const port = flag === -1 ? Number(process.env.PORT) : Number(process.argv[flag + 1]);
${extra}
createServer((req, res) => { res.writeHead(req.url === "${route}" ? 200 : 404); res.end("ok"); }).listen(port, "127.0.0.1");`;

export function stackWorkspace(scripts: { site: string; web: string; api: string }) {
  const dir = mkdtempSync(join(tmpdir(), "slides-stack-fixture-"));
  const entries = [
    ["apps/site/node_modules/astro/bin/astro.mjs", scripts.site],
    ["apps/web/node_modules/vite/bin/vite.js", scripts.web],
    ["apps/api/src/index.ts", scripts.api],
    ["apps/api/dist/index.mjs", scripts.api],
  ] as const;
  for (const [rel, body] of entries) {
    const target = join(dir, rel);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, body);
  }
  return dir;
}

export async function allocateStackPorts() {
  const bind = () =>
    new Promise<number>((resolve) => {
      const server = createServer();
      server.listen(0, "127.0.0.1", () => {
        const info = server.address();
        const port = typeof info === "object" && info ? info.port : 0;
        server.close(() => resolve(port));
      });
    });
  return { site: await bind(), web: await bind(), api: await bind() };
}

export function removeStackWorkspace(dir: string) {
  rmSync(dir, { recursive: true, force: true });
}
