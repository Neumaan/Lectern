import { expect, test } from "vitest";
import { recordClerkCookies } from "../fakes/clerk.ts";
import { installSession } from "./lighthouse-workspace.ts";
import { appOrigin } from "../../config/ui-routes.ts";

test("sets an offline Lighthouse session on the workspace host only", async () => {
  const browser = recordClerkCookies();
  await installSession(browser, { url: appOrigin("site") });
  await installSession(browser, { url: appOrigin("api") });
  expect(browser.domains).toEqual([]);
  await installSession(browser, { url: appOrigin("web") });
  expect(browser.domains).toEqual([new URL(appOrigin("web")).hostname]);
});
