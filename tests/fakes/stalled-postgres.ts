import { createServer, type Socket } from "node:net";

// PostgreSQL AuthenticationOk and idle ReadyForQuery messages.
const startupAccepted = Buffer.from("5200000008000000005a0000000549", "hex");

export async function createStalledPostgres(stage: "startup" | "query") {
  const sockets = new Set<Socket>();
  let connections = 0;
  let queries = 0;
  const server = createServer((socket) => {
    connections += 1;
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    socket.on("error", () => socket.destroy());
    if (stage === "query") {
      socket.once("data", () => {
        socket.on("data", (data: Buffer) => {
          if (data[0] === "Q".charCodeAt(0)) queries += 1;
        });
        socket.write(startupAccepted);
      });
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("Expected a TCP listener");
  return {
    url: `postgresql://fixture@127.0.0.1:${address.port}/slides_local`,
    connectionCount: () => connections,
    queryCount: () => queries,
    async close() {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
