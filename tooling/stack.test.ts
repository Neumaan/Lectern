import { execFile } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { localStack } from "@acme/local-stack";
import { expect, test } from "vitest";
import { runStack } from "./stack.ts";

const run = promisify(execFile);
const host = "127.0.0.1";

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
  await new Promise<void>((resolve) => server.listen(0, host, resolve));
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

test.each(Object.entries(localStack.ports))(
  "reports a busy %s port and leaves its owner running",
  async (app, port) => {
    const listener = createServer();
    listener.listen(port, localStack.host);
    await once(listener, "listening");
    try {
      await expect(run(process.execPath, ["tooling/stack.ts", "start"], { timeout: 5000 })).rejects.toThrow(
        `${app} cannot listen on port ${port}: already in use`,
      );
      if (app === "site") {
        await expect(run(process.execPath, ["tooling/stack.ts", "dev"], { timeout: 5000 })).rejects.toThrow(
          `${app} cannot listen on port ${port}: already in use`,
        );
      }
      expect(listener.listening).toBe(true);
    } finally {
      listener.close();
      await once(listener, "close");
    }
  },
);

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
  const ready = Promise.withResolvers<void>();
  try {
    const stack = runStack("start", ready.resolve, cancellation.signal, options(root, ports));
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
  const ready = Promise.withResolvers<void>();
  try {
    const stack = runStack("start", ready.resolve, undefined, options(root, ports));
    await Promise.race([ready.promise, stack]);
    await expect(stack).rejects.toThrow(`site stopped on port ${ports.site} (2)`);
    await expectPortsFree(ports);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 30_000);
