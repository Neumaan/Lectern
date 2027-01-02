import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

export function readRequestBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let body = "";
    req.on("data", (chunk: Buffer) => {
      body += chunk.toString("utf8");
    });
    req.on("end", () => resolve(body));
  });
}

export function createLocalHttpServerHarness() {
  let activeServer: ReturnType<typeof createServer> | undefined;

  return {
    async start(handler: (req: IncomingMessage, res: ServerResponse) => void): Promise<string> {
      activeServer = createServer(handler);
      await new Promise<void>((resolve) => activeServer?.listen(0, "127.0.0.1", () => resolve()));
      const address = activeServer.address();
      if (!address || typeof address === "string") throw new Error("Server address unavailable");
      return `http://127.0.0.1:${address.port}`;
    },
    async close(): Promise<void> {
      if (!activeServer) return;
      await new Promise<void>((resolve) => activeServer?.close(() => resolve()));
      activeServer = undefined;
    },
  };
}

export function delayedOk(delayMs: number) {
  return (_req: IncomingMessage, res: ServerResponse) => {
    setTimeout(() => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    }, delayMs);
  };
}
