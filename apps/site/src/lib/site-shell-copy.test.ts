import { APP_ROUTES } from "@acme/config";
import { expect, test } from "vitest";
import {
  BOOKLET_TURN_HEADING,
  DEFAULT_FOOTER_HEADLINE,
  STATUS_HREF,
  ariaCurrentPage,
  bookletStyle,
  booleanAttr,
  defaultVisibleMarketing,
  dropdownPanelId,
  homeAriaLabel,
  resolveFooterGroups,
  resolveFooterHeadline,
  resolveFooterPrimaryAction,
  resolveHeaderItems,
  resolveMarketingHref,
} from "./site-shell-copy.ts";

const WORKSPACE = "https://app.example.test";

test("resolves marketing links against service status and workspace origin", () => {
  expect(resolveMarketingHref(STATUS_HREF, WORKSPACE, "https://status.example.test")).toBe(
    "https://status.example.test",
  );
  expect(resolveMarketingHref(APP_ROUTES.signIn, WORKSPACE, null)).toBe("https://app.example.test/sign-in");
  expect(resolveMarketingHref("/pricing", WORKSPACE, null)).toBe("/pricing");
});

test("resolves footer headline, CTA, and visible groups excluding hidden status links", () => {
  const marketing = defaultVisibleMarketing();
  expect(BOOKLET_TURN_HEADING).toBe("Your turn.");
  expect(resolveFooterHeadline({ sections: [] })).toBe(DEFAULT_FOOTER_HEADLINE);
  expect(resolveFooterHeadline(marketing)).toBe("Start with a paragraph.");

  const cta = resolveFooterPrimaryAction({
    header: marketing.header,
    workspaceUrl: WORKSPACE,
    getStartedLabel: "Get started",
    signInLabel: "Sign in",
  });
  expect(cta.href).toBe("https://app.example.test/sign-in");

  const resolved = resolveFooterGroups({
    footerGroups: marketing.footer,
    serviceStatusUrl: null,
    workspaceUrl: WORKSPACE,
  });
  expect(resolved.panelCount).toBe(1 + resolved.groups.length);
  for (const group of resolved.groups) {
    expect(group.items.some((item) => item.href === STATUS_HREF)).toBe(false);
  }
});

test("builds header model with active route markers and mobile links", () => {
  const marketing = defaultVisibleMarketing();
  const model = resolveHeaderItems({
    headerItems: marketing.header,
    workspaceUrl: WORKSPACE,
    serviceStatusUrl: null,
    appName: "Product",
    signInLabel: "Sign in",
    getStartedLabel: "Get started",
    currentPath: "/pricing/",
    showStorySteps: true,
  });
  expect(model.hasStoryStepsAttr).toBe("true");
  expect(model.homeAriaLabel).toContain("home");
  const pricing = model.navItems.find((entry) => entry.kind === "link" && entry.href === "/pricing");
  expect(pricing?.kind === "link" ? pricing.ariaCurrent : undefined).toBe("page");
  expect(model.dropdownPreviews).toHaveLength(2);
  expect(model.mobileLinks.some((link) => link.href === "https://app.example.test/sign-in")).toBe(true);
});

test("formats shell attribute helpers cleanly", () => {
  expect(bookletStyle(4)).toBe("--fold: 0; --panel-count: 4");
  expect(homeAriaLabel("Studio")).toBe("Studio home");
  expect(dropdownPanelId(2)).toBe("site-nav-dropdown-2");
  expect(booleanAttr(true)).toBe("true");
  expect(booleanAttr(false)).toBe("false");
  expect(ariaCurrentPage(true)).toBe("page");
  expect(ariaCurrentPage(false)).toBeUndefined();
});
