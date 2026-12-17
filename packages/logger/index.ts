import { pino, type DestinationStream } from "pino";

export function createLogger(destination: DestinationStream = pino.destination(1)) {
  return pino(
    {
      redact: {
        paths: ["req.headers.authorization", "req.headers.cookie", 'res.headers["set-cookie"]'],
        remove: true,
      },
    },
    destination,
  );
}
