import { expect, test } from "vitest";
import { createAssetsBinding } from "./workers-assets.ts";

test("serves a file only at its exact path and records every path asked for", async () => {
  const assets = createAssetsBinding({ "/index.html": "<p>shell</p>" });
  const served = await assets.fetch(new Request("https://app.example.test/index.html"));
  expect([served.status, await served.text()]).toEqual([200, "<p>shell</p>"]);
  const head = await assets.fetch(new Request("https://app.example.test/index.html", { method: "HEAD" }));
  expect([head.status, head.body]).toEqual([200, null]);
  for (const path of ["/", "/index", "/missing.js"]) {
    expect((await assets.fetch(new Request(`https://app.example.test${path}`))).status, path).toBe(404);
  }
  expect(assets.requested).toEqual(["/index.html", "/index.html", "/", "/index", "/missing.js"]);
});
