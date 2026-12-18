import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, vi } from "vitest";
import { runStack } from "./stack.ts";

const stackCli = fileURLToPath(new URL("./stack.ts", import.meta.url));
const httpReady = (extra = "") => `import { createServer } from "node:http";
const flag = process.argv.indexOf("--port");
const port = flag === -1 ? Number(process.env.PORT) : Number(process.argv[flag + 1]);
${extra}
createServer((_req, res) => { res.writeHead(200); res.end("ok"); }).listen(port, "127.0.0.1");`;

function makeWorkspace(scripts: { site: string; web: string; api: string }) {
  const dir = mkdtempSync(join(tmpdir(), "slides-lifecycle-"));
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

async function allocateThreePorts() {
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

test("dev mode launches all three entrypoints with expected flags and streams prefixed logs", async () => {
  const echo = (tag: string) =>
    httpReady(
      `console.log("${tag}-args=" + JSON.stringify(process.argv.slice(2)) + " port=" + process.env.PORT); console.error("${tag}-err");`,
    );
  const dir = makeWorkspace({ site: echo("site"), web: echo("web"), api: echo("api") });
  const ports = await allocateThreePorts();
  const stdout: string[] = [];
  const stderr: string[] = [];
  const outSpy = vi
    .spyOn(process.stdout, "write")
    .mockImplementation((chunk) => Boolean(stdout.push(String(chunk))));
  const errSpy = vi
    .spyOn(process.stderr, "write")
    .mockImplementation((chunk) => Boolean(stderr.push(String(chunk))));
  const cancel = new AbortController();
  const ready = Promise.withResolvers<void>();
  try {
    const running = runStack("dev", ready.resolve, cancel.signal, {
      appsRoot: join(dir, "apps"),
      host: "127.0.0.1",
      ports,
      startupDeadline: 10_000,
      shutdownDeadline: 2_000,
    });
    await Promise.race([ready.promise, running]);
    cancel.abort();
    await running;
    const out = stdout.join("");
    const err = stderr.join("");
    expect(out).toContain(`[site] site-args=["dev","--host","127.0.0.1","--port","${ports.site}"]`);
    expect(out).toContain(`[web] web-args=["dev","--host","127.0.0.1","--port","${ports.web}","--strictPort"]`);
    expect(out).toContain(`[api] api-args=[] port=${ports.api}`);
    expect(err).toContain("[api] api-err");
  } finally {
    outSpy.mockRestore();
    errSpy.mockRestore();
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);

test("retries non-200 readiness responses before marking the stack ready", async () => {
  const retrySite = `import { createServer } from "node:http";
const port = Number(process.argv[process.argv.indexOf("--port") + 1]);
let count = 0;
createServer((_req, res) => { count += 1; res.writeHead(count === 1 ? 503 : 200); res.end("ok"); }).listen(port, "127.0.0.1");`;
  const dir = makeWorkspace({ site: retrySite, web: httpReady(), api: httpReady() });
  const ports = await allocateThreePorts();
  const cancel = new AbortController();
  const ready = Promise.withResolvers<void>();
  let becameReady = false;
  void ready.promise.then(() => {
    becameReady = true;
    cancel.abort();
  });
  try {
    await runStack("start", ready.resolve, cancel.signal, {
      appsRoot: join(dir, "apps"),
      host: "127.0.0.1",
      ports,
      startupDeadline: 10_000,
      shutdownDeadline: 2_000,
    });
    expect(becameReady).toBe(true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);

test("fails when an application misses the startup deadline and when port binding fails", async () => {
  const hungApi = `import { createServer } from "node:http";
const port = Number(process.env.PORT);
createServer(() => {}).listen(port, "127.0.0.1");`;
  const dir = makeWorkspace({ site: httpReady(), web: httpReady(), api: hungApi });
  const ports = await allocateThreePorts();
  try {
    await expect(
      runStack("start", () => {}, undefined, {
        appsRoot: join(dir, "apps"),
        host: "127.0.0.1",
        ports,
        startupDeadline: 1_500,
        shutdownDeadline: 2_000,
      }),
    ).rejects.toThrow(`api did not become ready on port ${ports.api}`);

    await expect(
      runStack("start", () => {}, undefined, {
        appsRoot: join(dir, "apps"),
        host: "256.256.256.256",
        ports,
      }),
    ).rejects.toThrow("cannot listen on port");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);

test("handles pre-aborted cancellation, missing app directory, and signal listener cleanup", async () => {
  const beforeSigint = process.listenerCount("SIGINT");
  const beforeSigterm = process.listenerCount("SIGTERM");
  const preAborted = new AbortController();
  preAborted.abort();
  let readyCalls = 0;
  await runStack("start", () => (readyCalls += 1), preAborted.signal);
  expect(readyCalls).toBe(0);
  expect(process.listenerCount("SIGINT")).toBe(beforeSigint);
  expect(process.listenerCount("SIGTERM")).toBe(beforeSigterm);

  const missingDir = join(tmpdir(), `slides-missing-${Date.now()}`);
  const ports = await allocateThreePorts();
  await expect(runStack("start", () => {}, undefined, { appsRoot: missingDir, ports })).rejects.toThrow(
    "could not start",
  );
  expect(process.listenerCount("SIGINT")).toBe(beforeSigint);
});

test("CLI validates the mode argument and exits nonzero", () => {
  const usage = spawnSync(process.execPath, [stackCli, "unknown"], { encoding: "utf8", timeout: 10_000 });
  expect(usage.status).toBe(1);
  expect(usage.stderr).toBe("Use node tooling/stack.ts <dev|start>.\n");
});
