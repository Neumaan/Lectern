// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import {
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInput,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
} from "../../index.ts";

afterEach(cleanup);

test("renders Sidebar layout sections, separator and interactive input", async () => {
  const user = userEvent.setup();
  render(
    <div>
      <SidebarHeader>
        <SidebarInput aria-label="Filter slides" placeholder="Filter slides" />
      </SidebarHeader>
      <SidebarSeparator />
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Deck pages</SidebarGroupLabel>
          <SidebarGroupContent>Group body</SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>Status bar</SidebarFooter>
    </div>,
  );

  const input = screen.getByRole("textbox", { name: "Filter slides" });
  expect(input.getAttribute("data-slot")).toBe("sidebar-input");
  expect(input.className).toContain("h-8 px-2.5");
  expect(input.className).toContain("disabled:bg-disabled-bg");
  expect(input.className).toContain("aria-[invalid=true]:border-destructive");
  await user.type(input, "Intro");
  expect(screen.getByDisplayValue("Intro").getAttribute("data-slot")).toBe("sidebar-input");

  expect(document.querySelector('[data-slot="sidebar-header"]')).not.toBeNull();
  expect(document.querySelector('[data-slot="sidebar-separator"]')?.getAttribute("role")).toBe("separator");
  expect(document.querySelector('[data-slot="sidebar-content"]')).not.toBeNull();
  expect(screen.getByText("Deck pages").getAttribute("data-slot")).toBe("sidebar-group-label");
  expect(screen.getByText("Group body").getAttribute("data-slot")).toBe("sidebar-group-content");
  expect(screen.getByText("Status bar").getAttribute("data-slot")).toBe("sidebar-footer");
});

test("renders SidebarMenuButton active state, size, variant and badge count", () => {
  render(
    <SidebarGroup>
      <SidebarGroupContent>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton isActive size="sm" variant="outline">
              Assets
            </SidebarMenuButton>
            <SidebarMenuBadge>12</SidebarMenuBadge>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton>Themes</SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>,
  );

  const assetsButton = screen.getByRole("button", { name: "Assets" });
  expect(assetsButton.getAttribute("data-active")).toBe("true");
  expect(assetsButton.getAttribute("data-size")).toBe("sm");
  expect(assetsButton.className).toContain("border-border");
  expect(screen.getByRole("button", { name: "Themes" }).hasAttribute("data-active")).toBe(false);
  expect(document.querySelector('[data-slot="sidebar-menu-badge"]')?.textContent).toBe("12");
});
