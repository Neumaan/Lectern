import { expect, test } from "vitest";
import { localStack } from "../index.ts";

test("publishes the documented loopback ports and local settings copy name", () => {
  expect(localStack).toEqual({
    host: "127.0.0.1",
    guestHost: "localhost",
    workspaceHost: "workspace.localhost",
    ports: { site: 4321, web: 5173, api: 3000 },
    publicSettingsCopyName: "slides-public-settings-copy.json",
  });
});
