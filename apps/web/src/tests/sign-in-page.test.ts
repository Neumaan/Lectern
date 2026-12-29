// @vitest-environment jsdom
import { expect, test } from "vitest";
import { fetchHarness, published, publishedShell, requestPath } from "./sign-in-page.ts";

test("gives each test an empty sign-in root and answers the shell reads with the published values", async () => {
  expect(document.querySelectorAll("#root")).toHaveLength(1);
  fetchHarness.respondWith(publishedShell);
  const answer = (path: string) => publishedShell(`http://127.0.0.1:3000${path}`);
  expect(await answer("/rpc/workspace/content").json()).toEqual({ json: published });
  expect(await answer("/private/rpc/account/preferences/get").json()).toEqual({ json: { theme: "dark" } });
  expect(answer("/rpc/unknown").status).toBe(500);
  expect(requestPath(new Request("http://127.0.0.1:3000/sign-in/session?x=1"))).toBe("/sign-in/session");
  expect(fetchHarness.callCount).toBe(0);
});
