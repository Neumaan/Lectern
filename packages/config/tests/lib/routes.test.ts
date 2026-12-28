import { expect, test } from "vitest";
import { APP_ROUTES, publicSiteHref, publicSiteRouteSchema } from "../../index.ts";

test("builds relative or cross-origin site URLs from shared route constants", () => {
  expect(APP_ROUTES).toEqual({
    home: "/",
    help: "/help",
    workspace: "/app",
    signIn: "/sign-in",
    signUp: "/sign-up",
  });
  expect(publicSiteRouteSchema.parse("/help")).toBe("/help");
  expect(publicSiteHref("http://127.0.0.1:4321", "http://127.0.0.1:5173", APP_ROUTES.home)).toBe(
    "http://127.0.0.1:4321/",
  );
  expect(publicSiteHref("http://127.0.0.1:4321/", "http://127.0.0.1:5173", APP_ROUTES.help)).toBe(
    "http://127.0.0.1:4321/help",
  );
  expect(publicSiteHref("http://127.0.0.1:4321", "http://127.0.0.1:4321", APP_ROUTES.help)).toBe("/help");
});
