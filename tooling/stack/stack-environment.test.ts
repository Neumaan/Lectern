import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, vi } from "vitest";
import {
  allocateStackPorts,
  httpReady,
  removeStackWorkspace,
  stackWorkspace,
} from "../../tests/fakes/stack-fixtures.ts";
import { runStack, runStackCli } from "./stack.ts";

const stackCli = fileURLToPath(new URL("./stack.ts", import.meta.url));

function echoServer(tag: string, route: string, keys: string[]) {
  return httpReady(
    route,
    `const env = Object.fromEntries(${JSON.stringify(keys)}.map((key) => [key, process.env[key]]));
const entry = process.argv[1].replace(/\\\\/g, "/").split("/").slice(-3).join("/");
const portArg = process.argv.includes("--port") ? process.argv[process.argv.indexOf("--port") + 1] : undefined;
const reportedPort = process.env.PORT ?? portArg;
console.log("${tag}-args=" + JSON.stringify(process.argv.slice(2)) + " port=" + reportedPort + " entry=" + entry + " env=" + JSON.stringify(env)); console.error("${tag}-err");`,
  );
}

function stackOptions(dir: string, ports: { site: number; web: number; api: number }) {
  return {
    appsRoot: join(dir, "apps"),
    host: "127.0.0.1",
    ports,
    startupDeadline: 10_000,
    shutdownDeadline: 2_000,
  };
}

async function captureModeRun(mode: "dev" | "start") {
  const dir = stackWorkspace({
    site: echoServer("site", "/", ["APP_PROFILE", "PUBLIC_SITE_ORIGIN", "PUBLIC_WORKSPACE_URL"]),
    web: echoServer("web", "/sign-in", ["APP_PROFILE", "VITE_PUBLIC_SITE_ORIGIN", "VITE_API_ORIGIN"]),
    api: echoServer("api", "/healthz", ["APP_PROFILE", "HOST", "PORT", "WORKSPACE_ORIGIN"]),
  });
  const ports = await allocateStackPorts();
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
    const running = runStack(mode, () => ready.resolve(undefined), cancel.signal, stackOptions(dir, ports));
    await Promise.race([ready.promise, running]);
    cancel.abort();
    await running;
    return { out: stdout.join(""), err: stderr.join(""), ports };
  } finally {
    outSpy.mockRestore();
    errSpy.mockRestore();
    removeStackWorkspace(dir);
  }
}

test("dev and start modes pass expected flags, routes, and stdio streams", async () => {
  const devRun = await captureModeRun("dev");
  expect(devRun.out).toContain(`[site] site-args=["dev","--host","127.0.0.1","--port","${devRun.ports.site}"]`);
  expect(devRun.out).toContain(
    `[site] site-args=["dev","--host","127.0.0.1","--port","${devRun.ports.site}"] port=${devRun.ports.site} entry=astro/bin/astro.mjs env={"APP_PROFILE":"local","PUBLIC_SITE_ORIGIN":"http://127.0.0.1:${devRun.ports.site}","PUBLIC_WORKSPACE_URL":"http://127.0.0.1:${devRun.ports.web}/app"}`,
  );
  expect(devRun.out).toContain(
    `[web] web-args=["dev","--host","127.0.0.1","--port","${devRun.ports.web}","--strictPort"]`,
  );
  expect(devRun.out).toContain(
    `[web] web-args=["dev","--host","127.0.0.1","--port","${devRun.ports.web}","--strictPort"] port=${devRun.ports.web} entry=vite/bin/vite.js env={"APP_PROFILE":"local","VITE_PUBLIC_SITE_ORIGIN":"http://127.0.0.1:${devRun.ports.site}","VITE_API_ORIGIN":"http://127.0.0.1:${devRun.ports.api}"}`,
  );
  expect(devRun.out).toContain(`[api] api-args=[] port=${devRun.ports.api}`);
  expect(devRun.out).toContain(
    `[api] api-args=[] port=${devRun.ports.api} entry=api/src/index.ts env={"APP_PROFILE":"local","HOST":"127.0.0.1","PORT":"${devRun.ports.api}","WORKSPACE_ORIGIN":"http://127.0.0.1:${devRun.ports.web}"}`,
  );
  expect(devRun.err).toContain("[api] api-err");
  const startRun = await captureModeRun("start");
  expect(startRun.out).toContain(
    `[site] site-args=["preview","--config","astro.worker.config.mjs","--host","127.0.0.1","--port","${startRun.ports.site}"]`,
  );
  expect(startRun.out).toContain(
    `[web] web-args=["preview","--host","127.0.0.1","--port","${startRun.ports.web}","--strictPort"]`,
  );
  expect(startRun.out).toContain(`[api] api-args=[] port=${startRun.ports.api}`);
  expect(startRun.out).toContain(
    `[api] api-args=[] port=${startRun.ports.api} entry=api/dist/index.mjs env={"APP_PROFILE":"local","HOST":"127.0.0.1","PORT":"${startRun.ports.api}","WORKSPACE_ORIGIN":"http://127.0.0.1:${startRun.ports.web}"}`,
  );
}, 30_000);

test("retries non-200 readiness responses before marking the stack ready", async () => {
  const retrySite = `import { createServer } from "node:http";
const port = Number(process.argv[process.argv.indexOf("--port") + 1]);
let count = 0;
createServer((_req, res) => { count += 1; res.writeHead(count === 1 ? 503 : 200); res.end("ok"); }).listen(port, "127.0.0.1");`;
  const dir = stackWorkspace({ site: retrySite, web: httpReady("/sign-in"), api: httpReady("/healthz") });
  const ports = await allocateStackPorts();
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
    removeStackWorkspace(dir);
  }
}, 30_000);

test("recovers from a timed-out readiness probe and propagates non-AbortError cancellation", async () => {
  const slowFirst = `import { createServer } from "node:http";
const port = Number(process.env.PORT);
let count = 0;
createServer((_req, res) => { count += 1; if (count > 1) { res.writeHead(200); res.end("ok"); } }).listen(port, "127.0.0.1");`;
  const dir = stackWorkspace({ site: httpReady("/"), web: httpReady("/sign-in"), api: slowFirst });
  const ports = await allocateStackPorts();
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
    removeStackWorkspace(dir);
  }
}, 30_000);

test("fails when an application misses the startup deadline and reports port bind causes", async () => {
  const hungApi = `import { createServer } from "node:http";
const port = Number(process.env.PORT);
createServer(() => {}).listen(port, "127.0.0.1");`;
  const dir = stackWorkspace({ site: httpReady("/"), web: httpReady("/sign-in"), api: hungApi });
  const ports = await allocateStackPorts();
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
    removeStackWorkspace(dir);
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

  const dir = stackWorkspace({ site: httpReady("/"), web: httpReady("/sign-in"), api: httpReady("/healthz") });
  const ports = await allocateStackPorts();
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
    removeStackWorkspace(dir);
  }
  expect(process.listenerCount("SIGINT")).toBe(beforeSigint);
  expect(process.listenerCount("SIGTERM")).toBe(beforeSigterm);
});

test("rejects when app directory is missing and CLI validates mode usage", async () => {
  const parent = mkdtempSync(join(tmpdir(), "slides-missing-"));
  const ports = await allocateStackPorts();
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

test("aborts the stack on a real SIGINT listener and removes signal listeners", async () => {
  const dir = stackWorkspace({ site: httpReady("/"), web: httpReady("/sign-in"), api: httpReady("/healthz") });
  const ports = await allocateStackPorts();
  const before = process.listenerCount("SIGINT");
  const ready = Promise.withResolvers<undefined>();
  try {
    const running = runStack("start", () => ready.resolve(undefined), undefined, stackOptions(dir, ports));
    await Promise.race([ready.promise, running]);
    const added = process.listeners("SIGINT").slice(before);
    expect(added).toHaveLength(1);
    for (const listener of added) listener("SIGINT");
    await running;
    expect(process.listenerCount("SIGINT")).toBe(before);
  } finally {
    removeStackWorkspace(dir);
  }
}, 30_000);

test("propagates cancellation during startup without marking the stack ready", async () => {
  const dir = stackWorkspace({ site: httpReady("/"), web: httpReady("/sign-in"), api: httpReady("/healthz") });
  const ports = await allocateStackPorts();
  const cancel = new AbortController();
  let readyCalls = 0;
  try {
    const running = runStack("start", () => (readyCalls += 1), cancel.signal, stackOptions(dir, ports));
    cancel.abort(new Error("cancel during startup"));
    await expect(running).rejects.toThrow("cancel during startup");
    expect(readyCalls).toBe(0);
  } finally {
    removeStackWorkspace(dir);
  }
}, 30_000);

test("runStackCli handles dev readiness, error messages, and unknown modes", async () => {
  const out: string[] = [];
  const err: string[] = [];
  const writeOut = (text: string) => out.push(text);
  const writeErr = (text: string) => err.push(text);
  const rejectRaw = () => Promise.reject("raw");
  const prevExit = process.exitCode;
  process.exitCode = undefined;
  try {
    await runStackCli(["dev"], (_m, ready) => (ready(), Promise.resolve()), writeOut, writeErr);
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
