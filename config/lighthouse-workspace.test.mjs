import { expect, test } from "vitest";
import { recordClerkCookies } from "../tests/fakes/clerk.ts";
import installSession from "./lighthouse-workspace.cjs";
import { appOrigin } from "./ui-routes.ts";

test("sets an offline Lighthouse session on the workspace host only", async () => {
  const browser = recordClerkCookies();
  await installSession(browser, { url: appOrigin("site") });
  await installSession(browser, { url: appOrigin("api") });
  expect(browser.domains).toEqual([]);
  await installSession(browser, { url: appOrigin("web") });
  expect(browser.domains).toEqual([new URL(appOrigin("web")).hostname]);
});
