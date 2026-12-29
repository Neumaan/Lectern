import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { localStack } from "@acme/local-stack";
import { expect, test, vi } from "vitest";
import { type RunningApp, runStack, runStackCli, shouldPropagate, stop, stopAll } from "./stack.ts";

const run = promisify(execFile);
const host = localStack.host;

const fakeServer = `import { createServer } from "node:http";
const args = process.argv.slice(2);
const flag = args.indexOf("--port");
const port = flag === -1 ? Number(process.env.PORT) : Number(args[flag + 1]);
const server = createServer((_request, response) => {
  response.writeHead(200, { "content-type": "text/plain" });
  response.end("ok");
});
server.listen(port, "127.0.0.1");
`;

function fixtureRoot(apiBody: string, siteBody = fakeServer) {
  const root = mkdtempSync(join(tmpdir(), "slides-stack-"));
  const files = {
    "apps/site/node_modules/astro/bin/astro.mjs": siteBody,
    "apps/web/node_modules/vite/bin/vite.js": fakeServer,
    "apps/api/src/index.ts": apiBody,
    "apps/api/dist/index.mjs": apiBody,
  };
  for (const [file, contents] of Object.entries(files)) {
    const path = join(root, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, contents);
  }
  return root;
}

function listeningPort(server: Server) {
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected a TCP address.");
  return address.port;
}

async function listen(server: Server) {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, host, resolve);
  });
}

async function close(server: Server) {
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

async function freePorts() {
  const servers = [createServer(), createServer(), createServer()] as const;
  await Promise.all(servers.map(listen));
  const ports = {
    site: listeningPort(servers[0]),
    web: listeningPort(servers[1]),
    api: listeningPort(servers[2]),
  };
  await Promise.all(servers.map(close));
  return ports;
}

async function expectPortsFree(ports: { site: number; web: number; api: number }) {
  for (const port of [ports.site, ports.web, ports.api]) {
    const probe = createServer();
    await new Promise<void>((resolve, reject) => {
      probe.once("error", reject);
      probe.listen({ host, port, exclusive: true }, () => probe.close(() => resolve()));
    });
  }
}

function options(root: string, ports: { site: number; web: number; api: number }) {
  return { appsRoot: join(root, "apps"), host, ports, startupDeadline: 10_000, shutdownDeadline: 2_000 };
}

// Exercise the real CLI in a child process while the developer's own stack can keep running.
const busyPortCli = `
import { runStack, runStackCli } from "./tooling/stack/stack.ts";
const [mode, app, port] = process.argv.slice(1);
const ports = { site: 0, web: 0, api: 0, [app]: Number(port) };
await runStackCli([mode], (mode, ready) => runStack(mode, ready, undefined, { ports }));
`;

test.each(Object.keys(localStack.ports))("reports a busy %s port and leaves its owner running", async (app) => {
  const listener = createServer();
  await listen(listener);
  const port = listeningPort(listener);
  try {
    for (const mode of ["start", "dev"]) {
      const args = ["--input-type=module", "--eval", busyPortCli, mode, app, String(port)];
      await expect(run(process.execPath, args, { timeout: 5000 })).rejects.toMatchObject({
        code: 1,
        stderr: `${app} cannot listen on port ${port}: already in use\n`,
      });
      expect(listener.listening).toBe(true);
    }
  } finally {
    await close(listener);
  }
});

test("fails startup and stops sibling applications when a child exits early", async () => {
  const root = fixtureRoot("process.exit(1);\n");
  const ports = await freePorts();
  try {
    await expect(runStack("start", () => {}, undefined, options(root, ports))).rejects.toThrow(
      `api stopped on port ${ports.api}`,
    );
    await expectPortsFree(ports);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 30_000);

test("cancellation stops every owned application and releases the ports", async () => {
  const root = fixtureRoot(fakeServer);
  const ports = await freePorts();
  const cancellation = new AbortController();
  const ready = Promise.withResolvers<undefined>();
  try {
    const stack = runStack("start", () => ready.resolve(undefined), cancellation.signal, options(root, ports));
    await Promise.race([ready.promise, stack]);
    cancellation.abort();
    await stack;
    expect(cancellation.signal.aborted).toBe(true);
    await expectPortsFree(ports);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 30_000);

test("stops siblings and fails when a running application exits", async () => {
  const crashing = `${fakeServer}\nsetTimeout(() => process.exit(2), 1_000);\n`;
  const root = fixtureRoot(fakeServer, crashing);
  const ports = await freePorts();
  const ready = Promise.withResolvers<undefined>();
  try {
    const stack = runStack("start", () => ready.resolve(undefined), undefined, options(root, ports));
    await Promise.race([ready.promise, stack]);
    await expect(stack).rejects.toThrow(`site stopped on port ${ports.site} (2)`);
    await expectPortsFree(ports);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 30_000);

async function awaitClosed(promise: Promise<undefined>) {
  await promise;
}

function fakeApp(
  name: RunningApp["name"],
  behavior: {
    pid?: number | undefined;
    exitCode?: number | null;
    signalCode?: NodeJS.Signals | null;
    onKill?: (signal?: NodeJS.Signals | number) => void;
    hasStreams?: boolean;
  } = {},
) {
  const signals: Array<NodeJS.Signals | number | undefined> = [];
  const closed = Promise.withResolvers<undefined>();
  const stdout = behavior.hasStreams === false ? null : { destroy: vi.fn() };
  const stderr = behavior.hasStreams === false ? null : { destroy: vi.fn() };
  const unref = vi.fn();
  const child: RunningApp["child"] = {
    pid: "pid" in behavior ? behavior.pid : 1234,
    exitCode: behavior.exitCode ?? null,
    signalCode: behavior.signalCode ?? null,
    stdout,
    stderr,
    kill: (signal) => {
      signals.push(signal);
      behavior.onKill?.(signal);
      return true;
    },
    unref,
  };
  const close = () => closed.resolve(undefined);
  return { app: { name, child, closed: awaitClosed(closed.promise) }, signals, stdout, stderr, unref, close };
}

test("stop skips processes that have already exited or lack a pid", async () => {
  const noPid = fakeApp("site", { pid: undefined });
  const exited = fakeApp("web", { exitCode: 0 });
  const signaled = fakeApp("api", { signalCode: "SIGTERM" });
  await Promise.all([stop(noPid.app), stop(exited.app), stop(signaled.app)]);
  expect(noPid.signals).toEqual([]);
  expect(exited.signals).toEqual([]);
  expect(signaled.signals).toEqual([]);
});

test("stop escalates to SIGKILL, handles hung stdio cleanup, and reports deadline errors", async () => {
  const killedOnSigkill = fakeApp("site", {
    onKill: (signal) => {
      if (signal === "SIGKILL") killedOnSigkill.close();
    },
  });
  await expect(stop(killedOnSigkill.app, { shutdownDeadline: 20 })).rejects.toThrow(
    `site exceeded the 20 ms shutdown deadline on port ${localStack.ports.site}.`,
  );
  expect(killedOnSigkill.signals).toEqual(["SIGTERM", "SIGKILL"]);
  expect(killedOnSigkill.stdout?.destroy).not.toHaveBeenCalled();
  expect(killedOnSigkill.unref).not.toHaveBeenCalled();

  const hung = fakeApp("web");
  await expect(stop(hung.app, { shutdownDeadline: 20 })).rejects.toThrow(
    `web exceeded the 20 ms shutdown deadline on port ${localStack.ports.web}.`,
  );
  expect(hung.signals).toEqual(["SIGTERM", "SIGKILL"]);
  expect(hung.stdout?.destroy).toHaveBeenCalledTimes(1);
  expect(hung.stderr?.destroy).toHaveBeenCalledTimes(1);
  expect(hung.unref).toHaveBeenCalledTimes(1);

  const hungNoStreams = fakeApp("api", { hasStreams: false });
  await expect(stop(hungNoStreams.app, { shutdownDeadline: 20 })).rejects.toThrow(
    `api exceeded the 20 ms shutdown deadline on port ${localStack.ports.api}.`,
  );
  expect(hungNoStreams.unref).toHaveBeenCalledTimes(1);
});

test("stopAll aggregates multiple shutdown errors with newlines", async () => {
  const clean = fakeApp("site", {
    onKill: (signal) => {
      if (signal === "SIGTERM") clean.close();
    },
  });
  const slowWeb = fakeApp("web", {
    onKill: (signal) => {
      if (signal === "SIGKILL") slowWeb.close();
    },
  });
  const slowApi = fakeApp("api", {
    onKill: (signal) => {
      if (signal === "SIGKILL") slowApi.close();
    },
  });
  const err = await stopAll([clean.app, slowWeb.app, slowApi.app], { shutdownDeadline: 20 }).catch(
    (reason: unknown) => reason,
  );
  expect(err).toBeInstanceOf(Error);
  if (!(err instanceof Error)) throw new Error("Expected shutdown error.");
  expect(err.message).toBe(
    [
      `Error: web exceeded the 20 ms shutdown deadline on port ${localStack.ports.web}.`,
      `Error: api exceeded the 20 ms shutdown deadline on port ${localStack.ports.api}.`,
    ].join("\n"),
  );
});

test("shouldPropagate distinguishes default AbortError from real failures", () => {
  const active = new AbortController();
  const aborted = new AbortController();
  aborted.abort();
  const customAbort = new AbortController();
  customAbort.abort(new Error("boom"));
  expect(shouldPropagate(new DOMException("x", "AbortError"), active.signal)).toBe(true);
  expect(shouldPropagate(new DOMException("other", "AbortError"), aborted.signal)).toBe(true);
  expect(shouldPropagate(customAbort.signal.reason, customAbort.signal)).toBe(true);
  expect(shouldPropagate(new DOMException("t", "TimeoutError"), aborted.signal)).toBe(true);
  expect(shouldPropagate(aborted.signal.reason, aborted.signal)).toBe(false);
});

test("reports EADDRINUSE in-process and uses default CLI writers", async () => {
  const listener = createServer();
  await listen(listener);
  const busyPort = listeningPort(listener);
  const outSpy = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  const errSpy = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  const prevExit = process.exitCode;
  try {
    await expect(
      runStack("start", () => {}, undefined, { host, ports: { site: busyPort, web: 0, api: 0 } }),
    ).rejects.toThrow(`site cannot listen on port ${busyPort}: already in use`);
    await runStackCli(["dev"], (_mode, ready) => {
      ready();
      return Promise.resolve();
    });
    await runStackCli(["bad"]);
    expect(outSpy).toHaveBeenCalledWith("Slides stack ready\n");
    expect(errSpy).toHaveBeenCalledWith("Use node tooling/stack/stack.ts <dev|start>.\n");
  } finally {
    process.exitCode = prevExit;
    outSpy.mockRestore();
    errSpy.mockRestore();
    await close(listener);
  }
});
