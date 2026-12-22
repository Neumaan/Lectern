// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
  NavigationMenuViewport,
  navigationMenuTriggerStyle,
} from "../../index.ts";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("renders NavigationMenu trigger with chevron, viewport and styled link", () => {
  expect(navigationMenuTriggerStyle()).toContain("rounded-md");
  render(
    <NavigationMenu>
      <NavigationMenuList>
        <NavigationMenuItem>
          <NavigationMenuTrigger>Docs</NavigationMenuTrigger>
          <NavigationMenuContent>
            <NavigationMenuLink href="#intro">Intro</NavigationMenuLink>
          </NavigationMenuContent>
        </NavigationMenuItem>
        <NavigationMenuItem>
          <NavigationMenuLink className={navigationMenuTriggerStyle()} href="#pricing">
            Pricing
          </NavigationMenuLink>
        </NavigationMenuItem>
      </NavigationMenuList>
      <NavigationMenuViewport />
    </NavigationMenu>,
  );

  expect(document.querySelector('[data-slot="navigation-menu-list"]')?.tagName).toBe("UL");
  expect(document.querySelector('[data-slot="navigation-menu-trigger"] svg')).not.toBeNull();
  const pricingLink = screen.getByRole("link", { name: "Pricing" });
  expect(pricingLink.getAttribute("data-slot")).toBe("navigation-menu-link");
  expect(pricingLink.getAttribute("href")).toBe("#pricing");
});
