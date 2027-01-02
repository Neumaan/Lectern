import { expect, test } from "vitest";
import {
  ADMIN_CONFIG_PATH,
  ADMIN_PATH,
  APP_ROUTES,
  CONFIG_HISTORY_PATH,
  CONFIG_INTERNAL_PREFIX,
  READINESS_PATH,
  publicSiteHref,
  publicSiteRouteSchema,
} from "../../index.ts";

test("builds relative or cross-origin site URLs from shared route constants", () => {
  expect(APP_ROUTES).toEqual({
    home: "/",
    help: "/help",
    workspace: "/app",
    create: "/app/create",
    preferences: "/app/settings/preferences",
    profile: "/app/settings/profile",
    security: "/app/settings/security",
    billing: "/app/billing",
    billingCredits: "/app/billing/credits",
    billingInvoices: "/app/billing/invoices",
    billingCheckoutReturn: "/app/billing/checkout/return",
    signIn: "/sign-in",
    signUp: "/sign-up",
  });
  expect({ ADMIN_PATH, ADMIN_CONFIG_PATH, CONFIG_INTERNAL_PREFIX, CONFIG_HISTORY_PATH, READINESS_PATH }).toEqual({
    ADMIN_PATH: "/admin",
    ADMIN_CONFIG_PATH: "/admin/config",
    CONFIG_INTERNAL_PREFIX: "/internal/config",
    CONFIG_HISTORY_PATH: "/internal/config/history",
    READINESS_PATH: "/readyz",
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
