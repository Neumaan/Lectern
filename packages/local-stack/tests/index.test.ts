import { expect, test } from "vitest";
import { localStack } from "../index.ts";

test("publishes the documented loopback ports for each application", () => {
  expect(localStack).toEqual({
    host: "127.0.0.1",
    guestHost: "localhost",
    workspaceHost: "127.0.0.2",
    ports: { site: 4321, web: 5173, api: 3000 },
  });
});
