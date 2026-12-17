import { execFile } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { promisify } from "node:util";
import { localStack } from "@acme/local-stack";
import { expect, test } from "vitest";

const run = promisify(execFile);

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
      expect(listener.listening).toBe(true);
    } finally {
      listener.close();
      await once(listener, "close");
    }
  },
);
