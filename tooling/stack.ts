import { spawn, type ChildProcess } from "node:child_process";
import { get } from "node:http";
import { createServer } from "node:net";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { localStack as local } from "@acme/local-stack";

type Mode = "dev" | "start";
type AppName = keyof typeof local.ports;
type App = { name: AppName; entry: string; args: string[]; route: string };
type RunningApp = { name: AppName; child: ChildProcess; closed: Promise<void> };

const appsRoot = fileURLToPath(new URL("../apps/", import.meta.url));
const startupDeadline = 40_000;
const shutdownDeadline = 5_000;

function applications(mode: Mode): App[] {
  return [
    {
      name: "site",
      entry: "node_modules/astro/bin/astro.mjs",
      args: [mode === "dev" ? "dev" : "preview"],
      route: "/",
    },
    {
      name: "web",
      entry: "node_modules/vite/bin/vite.js",
      args: mode === "dev" ? ["dev"] : ["preview"],
      route: "/app",
    },
    { name: "api", entry: mode === "dev" ? "src/index.ts" : "dist/index.mjs", args: [], route: "/healthz" },
  ];
}

function checkPort(name: AppName, signal: AbortSignal) {
  const port = local.ports[name];
  return new Promise<void>((resolve, reject) => {
    const probe = createServer();
    probe.once("error", (error: NodeJS.ErrnoException) => {
      const reason = error.code === "EADDRINUSE" ? "already in use" : (error.code ?? error.message);
      reject(new Error(`${name} cannot listen on port ${port}: ${reason}`, { cause: error }));
    });
    probe.once("close", resolve);
    probe.listen({ host: local.host, port, exclusive: true, signal }, () => probe.close());
  });
}

function childArgs(app: App) {
  if (app.name === "api") return [app.entry];
  const args = [app.entry, ...app.args, "--host", local.host, "--port", String(local.ports[app.name])];
  if (app.name === "web") args.push("--strictPort");
  return args;
}

function launch(app: App, controller: AbortController): RunningApp {
  const child = spawn(process.execPath, childArgs(app), {
    cwd: join(appsRoot, app.name),
    env: app.name === "api" ? { ...process.env, PORT: String(local.ports.api) } : process.env,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  createInterface({ input: child.stdout }).on("line", (line: string) =>
    process.stdout.write(`[${app.name}] ${line}\n`),
  );
  createInterface({ input: child.stderr }).on("line", (line: string) =>
    process.stderr.write(`[${app.name}] ${line}\n`),
  );
  child.once("error", (error) => controller.abort(new Error(`${app.name} could not start: ${error.message}`)));
  const closed = new Promise<void>((resolve) => {
    child.once("close", (code, signal) => {
      controller.abort(new Error(`${app.name} stopped on port ${local.ports[app.name]} (${signal ?? code})`));
      resolve();
    });
  });
  return { name: app.name, child, closed };
}

function probeHttp(app: App, signal: AbortSignal) {
  return new Promise<boolean>((resolve) => {
    const request = get(
      {
        hostname: local.host,
        port: local.ports[app.name],
        path: app.route,
        signal,
      },
      (response) => {
        response.resume();
        resolve(response.statusCode === 200);
      },
    );
    request.setTimeout(750, () => request.destroy());
    request.once("error", () => resolve(false));
  });
}

async function waitForApp(app: App, signal: AbortSignal) {
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(startupDeadline)]);
  try {
    while (!deadline.aborted) {
      if (await probeHttp(app, deadline)) return;
      await delay(150, undefined, { signal: deadline });
    }
  } catch (error) {
    if (!deadline.aborted) throw error;
  }
  if (signal.aborted) signal.throwIfAborted();
  throw new Error(`${app.name} did not become ready on port ${local.ports[app.name]}`);
}

async function stop({ name, child, closed }: RunningApp) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  const exited = closed.then(() => true);
  child.kill("SIGTERM");
  if (await Promise.race([exited, delay(shutdownDeadline, false, { ref: false })])) return;
  child.kill("SIGKILL");
  if (!(await Promise.race([exited, delay(1_000, false, { ref: false })]))) {
    child.stdout?.destroy();
    child.stderr?.destroy();
    child.unref();
  }
  throw new Error(`${name} exceeded the ${shutdownDeadline} ms shutdown deadline on port ${local.ports[name]}.`);
}

async function stopAll(running: RunningApp[]) {
  const results = await Promise.allSettled(running.map(stop));
  const errors = results.flatMap((result) => (result.status === "rejected" ? [String(result.reason)] : []));
  if (errors.length) throw new Error(errors.join("\n"));
}

export async function runStack(mode: Mode, ready: () => void, cancellation?: AbortSignal) {
  const controller = new AbortController();
  const signal = cancellation ? AbortSignal.any([controller.signal, cancellation]) : controller.signal;
  const interrupted = () => controller.abort();
  process.once("SIGINT", interrupted);
  process.once("SIGTERM", interrupted);
  const running: RunningApp[] = [];
  const apps = applications(mode);
  try {
    signal.throwIfAborted();
    await Promise.all(apps.map(({ name }) => checkPort(name, signal)));
    signal.throwIfAborted();
    for (const app of apps) running.push(launch(app, controller));
    await Promise.all(apps.map((app) => waitForApp(app, signal)));
    signal.throwIfAborted();
    ready();
    signal.throwIfAborted();
    await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
    signal.throwIfAborted();
  } catch (error) {
    if (
      !signal.aborted ||
      error !== signal.reason ||
      !(error instanceof DOMException && error.name === "AbortError")
    )
      throw error;
  } finally {
    controller.abort();
    try {
      await stopAll(running);
    } finally {
      process.removeListener("SIGINT", interrupted);
      process.removeListener("SIGTERM", interrupted);
    }
  }
}

if (import.meta.main) {
  const mode = process.argv[2];
  if (mode === "dev" || mode === "start") {
    await runStack(mode, () => process.stdout.write("Slides stack ready\n")).catch((error: unknown) => {
      process.stderr.write(`${error instanceof Error ? error.message : "Slides stack failed"}\n`);
      process.exitCode = 1;
    });
  } else {
    process.stderr.write("Use node tooling/stack.ts <dev|start>.\n");
    process.exitCode = 1;
  }
}
