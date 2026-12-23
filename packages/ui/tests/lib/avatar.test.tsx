// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Avatar, AvatarBadge, AvatarFallback, AvatarGroup, AvatarGroupCount, AvatarImage } from "../../index.ts";

afterEach(cleanup);

test("renders composable AvatarGroup with fallback, badge and count", () => {
  render(
    <AvatarGroup>
      <Avatar size="sm">
        <AvatarImage alt="Ada" src="https://example.test/ada.png" />
        <AvatarFallback>AD</AvatarFallback>
        <AvatarBadge size="sm" />
      </Avatar>
      <AvatarGroupCount>+3</AvatarGroupCount>
    </AvatarGroup>,
  );
  const group = document.querySelector('[data-slot="avatar-group"]');
  expect(group?.children).toHaveLength(2);
  expect(document.querySelector('[data-slot="avatar"]')?.getAttribute("data-size")).toBe("sm");
  expect(screen.getByText("AD").getAttribute("data-slot")).toBe("avatar-fallback");
  expect(document.querySelector('[data-slot="avatar-badge"]')?.className).toContain("size-2");
  expect(screen.getByText("+3").getAttribute("data-slot")).toBe("avatar-group-count");
});

test("renders shorthand Avatar fallback without children", () => {
  render(<Avatar alt="Grace" fallback="GH" size="lg" />);
  expect(document.querySelector('[data-slot="avatar"]')?.getAttribute("data-size")).toBe("lg");
  expect(screen.getByText("GH").getAttribute("data-slot")).toBe("avatar-fallback");
});
