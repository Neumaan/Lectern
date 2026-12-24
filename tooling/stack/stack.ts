import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { get } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { SETTINGS_SCHEMA_VERSION, defaultProductSettings, publishedSettingsEnvelopeSchema } from "@acme/config";
import { localStack as local } from "@acme/local-stack";

type StoppableChild = {
  pid?: number | undefined;
  exitCode: number | null;
  signalCode: NodeJS.Signals | null;
  stdout?: { destroy: () => unknown } | null;
  stderr?: { destroy: () => unknown } | null;
  kill: (signal?: NodeJS.Signals | number) => boolean;
  unref: () => unknown;
};
type Mode = "dev" | "start";
type AppName = keyof typeof local.ports;
type App = { name: AppName; entry: string; args: string[]; route: string };
export type RunningApp = { name: AppName; child: StoppableChild; closed: Promise<void> };
type StackSettings = {
  appsRoot: string;
  host: string;
  ports: Readonly<Record<AppName, number>>;
  startupDeadline: number;
  shutdownDeadline: number;
};
export type StackOptions = Partial<StackSettings> & { externalApi?: boolean };

const defaults: StackSettings = {
  appsRoot: fileURLToPath(new URL("../../apps/", import.meta.url)),
  host: local.host,
  ports: local.ports,
  startupDeadline: 40_000,
  shutdownDeadline: 5_000,
};
const defaultPublicCopyFile = join(tmpdir(), "slides-public-settings-copy.json");

function ensureLocalPublicCopyFile(): string {
  const configured = process.env["PUBLIC_SETTINGS_COPY_FILE"];
  if (configured !== undefined) return configured;
  if (!existsSync(defaultPublicCopyFile)) {
    mkdirSync(dirname(defaultPublicCopyFile), { recursive: true });
    const envelope = publishedSettingsEnvelopeSchema.parse({
      schemaVersion: SETTINGS_SCHEMA_VERSION,
      settingsVersion: 0,
      settings: defaultProductSettings,
      publishedAt: new Date().toISOString(),
    });
    writeFileSync(defaultPublicCopyFile, JSON.stringify(envelope, null, 2), "utf8");
  }
  return defaultPublicCopyFile;
}

function applications(mode: Mode): App[] {
  return [
    {
      name: "site",
      entry: "node_modules/astro/bin/astro.mjs",
      args: mode === "dev" ? ["dev"] : ["preview", "--config", "astro.worker.config.mjs"],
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

function checkPort(name: AppName, signal: AbortSignal, settings: StackSettings) {
  const port = settings.ports[name];
  return new Promise<void>((resolve, reject) => {
    const probe = createServer();
    probe.once("error", (error: NodeJS.ErrnoException) => {
      const reason = error.code === "EADDRINUSE" ? "already in use" : (error.code ?? error.message);
      reject(new Error(`${name} cannot listen on port ${port}: ${reason}`, { cause: error }));
    });
    probe.once("close", resolve);
    probe.listen({ host: settings.host, port, exclusive: true, signal }, () => probe.close());
  });
}

function childArgs(app: App, settings: StackSettings) {
  if (app.name === "api") return [app.entry];
  const args = [app.entry, ...app.args, "--host", settings.host, "--port", String(settings.ports[app.name])];
  if (app.name === "web") args.push("--strictPort");
  return args;
}

function childEnv(app: App, settings: StackSettings): NodeJS.ProcessEnv {
  const siteOrigin = `http://${settings.host}:${settings.ports.site}`;
  const webOrigin = `http://${settings.host}:${settings.ports.web}`;
  const apiOrigin = `http://${settings.host}:${settings.ports.api}`;
  if (app.name === "api") {
    return {
      ...process.env,
      APP_PROFILE: "local",
      HOST: settings.host,
      PORT: String(settings.ports.api),
      WORKSPACE_ORIGIN: webOrigin,
      PUBLIC_SITE_ORIGIN: siteOrigin,
      PUBLIC_SETTINGS_COPY_FILE:
        process.env["PRODUCT_SETTINGS_JSON"] === undefined ? ensureLocalPublicCopyFile() : undefined,
    };
  }
  if (app.name === "web") {
    return {
      ...process.env,
      APP_PROFILE: "local",
      VITE_PUBLIC_SITE_ORIGIN: siteOrigin,
      VITE_API_ORIGIN: apiOrigin,
    };
  }
  return {
    ...process.env,
    APP_PROFILE: "local",
    PUBLIC_SITE_ORIGIN: siteOrigin,
    PUBLIC_API_ORIGIN: apiOrigin,
    PUBLIC_WORKSPACE_URL: `${webOrigin}/app`,
  };
}

function launch(app: App, controller: AbortController, settings: StackSettings): RunningApp {
  const child = spawn(process.execPath, childArgs(app, settings), {
    cwd: join(settings.appsRoot, app.name),
    env: childEnv(app, settings),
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
      controller.abort(new Error(`${app.name} stopped on port ${settings.ports[app.name]} (${signal ?? code})`));
      resolve();
    });
  });
  return { name: app.name, child, closed };
}

function probeHttp(app: App, signal: AbortSignal, settings: StackSettings) {
  return new Promise<boolean>((resolve) => {
    const request = get(
      {
        hostname: settings.host,
        port: settings.ports[app.name],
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

async function waitForApp(app: App, signal: AbortSignal, settings: StackSettings) {
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(settings.startupDeadline)]);
  try {
    while (!deadline.aborted) {
      if (await probeHttp(app, deadline, settings)) return;
      await delay(150, undefined, { signal: deadline });
    }
  } catch (error) {
    if (!deadline.aborted) throw error;
  }
  if (signal.aborted) signal.throwIfAborted();
  throw new Error(`${app.name} did not become ready on port ${settings.ports[app.name]}`);
}

async function waitClosed(closed: Promise<void>) {
  await closed;
  return true;
}

export async function stop({ name, child, closed }: RunningApp, options: StackOptions = {}) {
  const settings: StackSettings = { ...defaults, ...options };
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  const exited = waitClosed(closed);
  child.kill("SIGTERM");
  if (await Promise.race([exited, delay(settings.shutdownDeadline, false, { ref: false })])) return;
  child.kill("SIGKILL");
  if (!(await Promise.race([exited, delay(1_000, false, { ref: false })]))) {
    child.stdout?.destroy();
    child.stderr?.destroy();
    child.unref();
  }
  throw new Error(
    `${name} exceeded the ${settings.shutdownDeadline} ms shutdown deadline on port ${settings.ports[name]}.`,
  );
}

export async function stopAll(running: RunningApp[], options: StackOptions = {}) {
  const results = await Promise.allSettled(running.map((app) => stop(app, options)));
  const errors = results.flatMap((result) => (result.status === "rejected" ? [String(result.reason)] : []));
  if (errors.length) throw new Error(errors.join("\n"));
}

export function shouldPropagate(error: unknown, signal: AbortSignal) {
  return (
    !signal.aborted || error !== signal.reason || !(error instanceof DOMException && error.name === "AbortError")
  );
}

async function startApps(
  apps: App[],
  running: RunningApp[],
  controller: AbortController,
  settings: StackSettings,
) {
  const { signal } = controller;
  signal.throwIfAborted();
  await Promise.all(apps.map(({ name }) => checkPort(name, signal, settings)));
  signal.throwIfAborted();
  for (const app of apps) running.push(launch(app, controller, settings));
  await Promise.all(apps.map((app) => waitForApp(app, signal, settings)));
  signal.throwIfAborted();
}

function bindSignals(controller: AbortController, cancellation?: AbortSignal) {
  const interrupted = () => controller.abort();
  const cancelled = () => controller.abort(cancellation?.reason);
  process.once("SIGINT", interrupted);
  process.once("SIGTERM", interrupted);
  if (cancellation?.aborted) cancelled();
  else cancellation?.addEventListener("abort", cancelled, { once: true });
  return () => {
    cancellation?.removeEventListener("abort", cancelled);
    process.removeListener("SIGINT", interrupted);
    process.removeListener("SIGTERM", interrupted);
  };
}

export async function runStack(
  mode: Mode,
  ready: () => void,
  cancellation?: AbortSignal,
  options: StackOptions = {},
) {
  const settings: StackSettings = { ...defaults, ...options };
  const controller = new AbortController();
  const { signal } = controller;
  const unbind = bindSignals(controller, cancellation);
  const running: RunningApp[] = [];
  try {
    const apps = applications(mode).filter(({ name }) => name !== "api" || !options.externalApi);
    await startApps(apps, running, controller, settings);
    ready();
    signal.throwIfAborted();
    await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
    signal.throwIfAborted();
  } catch (error) {
    if (shouldPropagate(error, signal)) throw error;
  } finally {
    controller.abort();
    try {
      await stopAll(running, settings);
    } finally {
      unbind();
    }
  }
}

export async function runStackCli(
  args: string[],
  run: typeof runStack = runStack,
  writeOut: (text: string) => void = (text) => process.stdout.write(text),
  writeErr: (text: string) => void = (text) => process.stderr.write(text),
) {
  const mode = args[0];
  if (mode === "dev" || mode === "start") {
    await run(mode, () => writeOut("Slides stack ready\n")).catch((error: unknown) => {
      writeErr(`${error instanceof Error ? error.message : "Slides stack failed"}\n`);
      process.exitCode = 1;
    });
  } else {
    writeErr("Use node tooling/stack/stack.ts <dev|start>.\n");
    process.exitCode = 1;
  }
}

if (import.meta.main) await runStackCli(process.argv.slice(2));
