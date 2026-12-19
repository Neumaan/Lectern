import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, vi } from "vitest";
import { runStack, runStackCli } from "./stack.ts";

const stackCli = fileURLToPath(new URL("./stack.ts", import.meta.url));
const httpReady = (route = "/", extra = "") => `import { createServer } from "node:http";
const flag = process.argv.indexOf("--port");
const port = flag === -1 ? Number(process.env.PORT) : Number(process.argv[flag + 1]);
${extra}
createServer((req, res) => { res.writeHead(req.url === "${route}" ? 200 : 404); res.end("ok"); }).listen(port, "127.0.0.1");`;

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

async function captureModeRun(mode: "dev" | "start") {
  const echo = (tag: string, route: string) =>
    httpReady(
      route,
      `console.log("${tag}-args=" + JSON.stringify(process.argv.slice(2)) + " port=" + process.env.PORT); console.error("${tag}-err");`,
    );
  const dir = makeWorkspace({ site: echo("site", "/"), web: echo("web", "/app"), api: echo("api", "/healthz") });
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
  const ready = Promise.withResolvers<undefined>();
  try {
    const running = runStack(mode, () => ready.resolve(undefined), cancel.signal, {
      appsRoot: join(dir, "apps"),
      host: "127.0.0.1",
      ports,
      startupDeadline: 10_000,
      shutdownDeadline: 2_000,
    });
    await Promise.race([ready.promise, running]);
    cancel.abort();
    await running;
    return { out: stdout.join(""), err: stderr.join(""), ports };
  } finally {
    outSpy.mockRestore();
    errSpy.mockRestore();
    rmSync(dir, { recursive: true, force: true });
  }
}

test("dev and start modes pass expected flags, routes, and stdio streams", async () => {
  const devRun = await captureModeRun("dev");
  expect(devRun.out).toContain(`[site] site-args=["dev","--host","127.0.0.1","--port","${devRun.ports.site}"]`);
  expect(devRun.out).toContain(
    `[web] web-args=["dev","--host","127.0.0.1","--port","${devRun.ports.web}","--strictPort"]`,
  );
  expect(devRun.out).toContain(`[api] api-args=[] port=${devRun.ports.api}`);
  expect(devRun.err).toContain("[api] api-err");
  const startRun = await captureModeRun("start");
  expect(startRun.out).toContain(
    `[site] site-args=["preview","--host","127.0.0.1","--port","${startRun.ports.site}"]`,
  );
  expect(startRun.out).toContain(
    `[web] web-args=["preview","--host","127.0.0.1","--port","${startRun.ports.web}","--strictPort"]`,
  );
  expect(startRun.out).toContain(`[api] api-args=[] port=${startRun.ports.api}`);
}, 30_000);

test("retries non-200 readiness responses before marking the stack ready", async () => {
  const retrySite = `import { createServer } from "node:http";
const port = Number(process.argv[process.argv.indexOf("--port") + 1]);
let count = 0;
createServer((_req, res) => { count += 1; res.writeHead(count === 1 ? 503 : 200); res.end("ok"); }).listen(port, "127.0.0.1");`;
  const dir = makeWorkspace({ site: retrySite, web: httpReady("/app"), api: httpReady("/healthz") });
  const ports = await allocateThreePorts();
  const cancel = new AbortController();
  const ready = Promise.withResolvers<undefined>();
  let becameReady = false;
  const abortWhenReady = (async () => {
    await ready.promise;
    becameReady = true;
    cancel.abort();
  })();
  try {
    await runStack("start", () => ready.resolve(undefined), cancel.signal, {
      appsRoot: join(dir, "apps"),
      host: "127.0.0.1",
      ports,
      startupDeadline: 10_000,
      shutdownDeadline: 2_000,
    });
    await abortWhenReady;
    expect(becameReady).toBe(true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);

test("recovers from a timed-out readiness probe and propagates non-AbortError cancellation", async () => {
  const slowFirst = `import { createServer } from "node:http";
const port = Number(process.env.PORT);
let count = 0;
createServer((_req, res) => { count += 1; if (count > 1) { res.writeHead(200); res.end("ok"); } }).listen(port, "127.0.0.1");`;
  const dir = makeWorkspace({ site: httpReady("/"), web: httpReady("/app"), api: slowFirst });
  const ports = await allocateThreePorts();
  const cancel = new AbortController();
  const ready = Promise.withResolvers<undefined>();
  const abortWhenReady = (async () => {
    await ready.promise;
    cancel.abort(new Error("custom stop"));
  })();
  try {
    await expect(
      runStack("start", () => ready.resolve(undefined), cancel.signal, {
        appsRoot: join(dir, "apps"),
        host: "127.0.0.1",
        ports,
        startupDeadline: 5_000,
        shutdownDeadline: 2_000,
      }),
    ).rejects.toThrow("custom stop");
    await abortWhenReady;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);

test("fails when an application misses the startup deadline and reports port bind causes", async () => {
  const hungApi = `import { createServer } from "node:http";
const port = Number(process.env.PORT);
createServer(() => {}).listen(port, "127.0.0.1");`;
  const dir = makeWorkspace({ site: httpReady("/"), web: httpReady("/app"), api: hungApi });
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

    const bindError = await runStack("start", () => {}, undefined, {
      appsRoot: join(dir, "apps"),
      host: "192.0.2.1",
      ports,
    }).catch((error: unknown) => error);
    expect(bindError).toBeInstanceOf(Error);
    if (!(bindError instanceof Error)) throw new Error("Expected bind error.");
    expect(bindError.message).toMatch(/cannot listen on port \d+: EADDRNOTAVAIL/u);
    expect(bindError.cause).toBeInstanceOf(Error);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);

test("handles pre-aborted cancellation, missing app directory, and signal listeners", async () => {
  const beforeSigint = process.listenerCount("SIGINT");
  const beforeSigterm = process.listenerCount("SIGTERM");
  const preAborted = new AbortController();
  preAborted.abort();
  let readyCalls = 0;
  await runStack("start", () => (readyCalls += 1), preAborted.signal);
  expect(readyCalls).toBe(0);
  expect(process.listenerCount("SIGINT")).toBe(beforeSigint);
  expect(process.listenerCount("SIGTERM")).toBe(beforeSigterm);

  const dir = makeWorkspace({ site: httpReady("/"), web: httpReady("/app"), api: httpReady("/healthz") });
  const ports = await allocateThreePorts();
  const cancel = new AbortController();
  const ready = Promise.withResolvers<undefined>();
  let duringSigint = 0;
  let duringSigterm = 0;
  try {
    const running = runStack(
      "start",
      () => {
        duringSigint = process.listenerCount("SIGINT");
        duringSigterm = process.listenerCount("SIGTERM");
        ready.resolve(undefined);
        cancel.abort(new DOMException("custom", "NotAbortError"));
      },
      cancel.signal,
      { appsRoot: join(dir, "apps"), host: "127.0.0.1", ports, startupDeadline: 10_000, shutdownDeadline: 2_000 },
    );
    await expect(running).rejects.toThrow("custom");
    expect(duringSigint).toBe(beforeSigint + 1);
    expect(duringSigterm).toBe(beforeSigterm + 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  expect(process.listenerCount("SIGINT")).toBe(beforeSigint);
  expect(process.listenerCount("SIGTERM")).toBe(beforeSigterm);
});

test("rejects when app directory is missing and CLI validates mode usage", async () => {
  const parent = mkdtempSync(join(tmpdir(), "slides-missing-"));
  const ports = await allocateThreePorts();
  try {
    await expect(
      runStack("start", () => {}, undefined, { appsRoot: join(parent, "absent"), ports }),
    ).rejects.toThrow("could not start");
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }

  const usage = spawnSync(process.execPath, [stackCli, "unknown"], { encoding: "utf8", timeout: 10_000 });
  expect(usage.status).toBe(1);
  expect(usage.stderr).toBe("Use node tooling/stack/stack.ts <dev|start>.\n");
});

test("runStackCli handles dev readiness, error messages, and unknown modes", async () => {
  const out: string[] = [];
  const err: string[] = [];
  const writeOut = (text: string) => out.push(text);
  const writeErr = (text: string) => err.push(text);
  const rejectRaw = () =>
    new Promise<undefined>((_resolve, reject) => {
      reject("raw");
    });
  const prevExit = process.exitCode;
  process.exitCode = undefined;
  try {
    await runStackCli(
      ["dev"],
      (_m, ready) => {
        ready();
        return Promise.resolve();
      },
      writeOut,
      writeErr,
    );
    await runStackCli(["start"], () => Promise.reject(new Error("boom")), writeOut, writeErr);
    await runStackCli(["start"], rejectRaw, writeOut, writeErr);
    await runStackCli(["bad"], undefined, writeOut, writeErr);
    expect(out).toEqual(["Slides stack ready\n"]);
    expect(err).toEqual(["boom\n", "Slides stack failed\n", "Use node tooling/stack/stack.ts <dev|start>.\n"]);
    expect(process.exitCode).toBe(1);
  } finally {
    process.exitCode = prevExit;
  }
});
