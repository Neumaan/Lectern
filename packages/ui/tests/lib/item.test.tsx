// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemFooter,
  ItemGroup,
  ItemHeader,
  ItemMedia,
  ItemSeparator,
  ItemTitle,
  itemVariants,
} from "../../index.ts";

afterEach(cleanup);

test("renders composable ItemGroup with header, media, content, actions and separator", () => {
  render(
    <ItemGroup>
      <Item size="sm" variant="muted">
        <ItemHeader>Header</ItemHeader>
        <ItemMedia variant="icon">*</ItemMedia>
        <ItemContent>
          <ItemTitle>Revision</ItemTitle>
          <ItemDescription>Saved</ItemDescription>
        </ItemContent>
        <ItemActions>Open</ItemActions>
        <ItemFooter>v2</ItemFooter>
      </Item>
      <ItemSeparator />
    </ItemGroup>,
  );
  const item = document.querySelector('[data-slot="item"]');
  expect(item?.getAttribute("data-size")).toBe("sm");
  expect(item?.getAttribute("data-variant")).toBe("muted");
  expect(document.querySelector('[data-slot="item-media"]')?.getAttribute("data-variant")).toBe("icon");
  expect(screen.getByText("Revision").getAttribute("data-slot")).toBe("item-title");
  expect(screen.getByText("Saved").tagName).toBe("P");
  expect(screen.getByText("Open").getAttribute("data-slot")).toBe("item-actions");
  expect(document.querySelector('[data-slot="item-separator"]')?.tagName).toBe("HR");
  expect(itemVariants({ size: "xs", variant: "muted" })).toContain("bg-muted");
});
