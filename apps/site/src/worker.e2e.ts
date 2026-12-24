import { localStack } from "@acme/local-stack";
import { expect, test } from "@playwright/test";

test("revalidates public HTML and caches only fingerprinted public assets immutably", async ({ request }) => {
  const site = `http://${localStack.host}:${localStack.ports.site}`;
  const share = `http://localhost:${localStack.ports.site}`;
  expect((await request.get(share + "/help")).status()).toBe(404);
  const help = await request.get(site + "/help");
  expect(help.status()).toBe(200);
  expect(help.headers()["cache-control"]).toBe("public, no-cache");
  expect((await request.get(share + "/help")).status()).toBe(404);

  const asset = /href="(\/_astro\/[^"/]+\.css)"/u.exec(await help.text())?.[1];
  expect(asset).toMatch(/^\/_astro\//u);
  const stylesheet = await request.get(`${site}${asset}`);
  expect(stylesheet.status()).toBe(200);
  expect(stylesheet.headers()["cache-control"]).toBe("public, max-age=31536000, immutable");
  const favicon = await request.get(site + "/favicon.png");
  expect(favicon.status()).toBe(200);
  expect(favicon.headers()["cache-control"]).toBe("public, no-cache");
});
