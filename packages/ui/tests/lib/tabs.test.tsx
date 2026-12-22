// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { Tabs, TabsContent, TabsList, TabsTrigger, tabsListVariants } from "../../index.ts";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("supports Tabs line variant, vertical orientation and disabled trigger", () => {
  expect(tabsListVariants({ variant: "line" })).toContain("border-b");
  render(
    <Tabs defaultValue="one" orientation="vertical">
      <TabsList variant="line">
        <TabsTrigger value="one">One</TabsTrigger>
        <TabsTrigger disabled value="two">
          Two
        </TabsTrigger>
      </TabsList>
      <TabsContent value="one">Vertical content</TabsContent>
      <TabsContent value="two">Disabled content</TabsContent>
    </Tabs>,
  );

  const list = document.querySelector('[data-slot="tabs-list"]');
  expect(list?.getAttribute("data-variant")).toBe("line");
  expect(list?.getAttribute("data-orientation")).toBe("vertical");
  const disabledTab = screen.getByRole("tab", { name: "Two" });
  expect(disabledTab.getAttribute("aria-disabled")).toBe("true");
  expect(disabledTab.hasAttribute("data-disabled")).toBe(true);
  expect(screen.getByRole("tabpanel").textContent).toBe("Vertical content");
});

test("switches active TabsContent when another enabled tab is clicked", async () => {
  const user = userEvent.setup();
  render(
    <Tabs defaultValue="overview">
      <TabsList>
        <TabsTrigger value="overview">Overview</TabsTrigger>
        <TabsTrigger value="notes">Notes</TabsTrigger>
      </TabsList>
      <TabsContent value="overview">Slide summary</TabsContent>
      <TabsContent value="notes">Speaker notes</TabsContent>
    </Tabs>,
  );

  await user.click(screen.getByRole("tab", { name: "Notes" }));
  expect(screen.getByRole("tab", { name: "Notes" }).getAttribute("aria-selected")).toBe("true");
  expect(screen.getByRole("tabpanel").textContent).toBe("Speaker notes");
});
