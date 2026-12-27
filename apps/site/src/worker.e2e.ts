import { defaultPublicContent } from "@acme/config";
import { localStack } from "@acme/local-stack";
import { expect, test } from "@playwright/test";

test("revalidates public HTML and caches only fingerprinted public assets immutably", async ({
  request,
  page,
}) => {
  const site = `http://${localStack.host}:${localStack.ports.site}`;
  const share = `http://${localStack.guestHost}:${localStack.ports.site}`;
  const unrouted = await request.get(share + "/help");
  expect(unrouted.status()).toBe(404);
  expect(await unrouted.text()).toBe(defaultPublicContent.copy.notFoundSiteMessage);
  const help = await request.get(site + "/help");
  expect(help.status()).toBe(200);
  expect(help.headers()["cache-control"]).toBe("public, no-cache");
  expect(help.headers()["x-content-type-options"]).toBe("nosniff");
  expect((await request.get(share + "/help")).status()).toBe(404);

  const asset = /href="(\/_astro\/[^"/]+\.css)"/u.exec(await help.text())?.[1];
  expect(asset).toMatch(/^\/_astro\//u);
  const stylesheet = await request.get(`${site}${asset}`);
  expect(stylesheet.status()).toBe(200);
  expect(stylesheet.headers()["cache-control"]).toBe("public, max-age=31536000, immutable");
  const otherVisitor = await page.request.get(`${share}${asset}`);
  expect(otherVisitor.status()).toBe(404);
  expect(otherVisitor.headers()["cache-control"]).toBe("no-store");
  const publicAgain = await page.request.get(`${site}${asset}`);
  expect(publicAgain.status()).toBe(200);
  expect(await publicAgain.text()).toBe(await stylesheet.text());
  const favicon = await request.get(site + "/favicon.png");
  expect(favicon.status()).toBe(200);
  expect(favicon.headers()["cache-control"]).toBe("public, no-cache");
});
