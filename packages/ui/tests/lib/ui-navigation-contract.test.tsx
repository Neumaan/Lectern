// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
  Breadcrumb,
  Pagination,
  Resizable,
  ScrollArea,
  Separator,
  Sidebar,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";
import { installOffsetWidthStub } from "../../../../tests/fakes/jsdom-layout.ts";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("renders Separator defaults and vertical orientation with exact classes", () => {
  renderWithUiKit(
    <div>
      <Separator aria-label="Default separator" />
      <Separator aria-label="Vertical separator" orientation="vertical" />
    </div>,
  );
  const horizontal = screen.getByRole("separator", { name: "Default separator" });
  expect(horizontal.getAttribute("data-orientation")).toBe("horizontal");
  expect(horizontal.getAttribute("aria-orientation")).toBe("horizontal");
  expect(horizontal.getAttribute("data-slot")).toBe("separator");
  expect(horizontal.className).toBe(
    "shrink-0 bg-border data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-px",
  );
  const vertical = screen.getByRole("separator", { name: "Vertical separator" });
  expect(vertical.getAttribute("data-orientation")).toBe("vertical");
});

test("renders Accordion trigger and panel classes and content", () => {
  renderWithUiKit(
    <Accordion defaultValue={["one"]}>
      <AccordionItem value="one">
        <AccordionHeader>
          <AccordionTrigger>Question</AccordionTrigger>
        </AccordionHeader>
        <AccordionPanel>Answer</AccordionPanel>
      </AccordionItem>
    </Accordion>,
  );
  const trigger = screen.getByRole("button", { name: "Question" });
  expect(trigger.getAttribute("data-slot")).toBe("accordion-trigger");
  expect(trigger.className).toContain("flex w-full flex-1 items-center justify-between");
  expect(trigger.className).toContain("py-3 text-start text-sm font-medium text-foreground");
  const panel = screen.getByRole("region", { name: "Question" });
  expect(panel.getAttribute("data-slot")).toBe("accordion-panel");
  expect(panel.className).toContain("overflow-hidden text-sm text-muted-foreground");
  fireEvent.click(trigger);
  expect(screen.queryByText("Answer")).toBeNull();
});

test("renders Tabs list, trigger and content with exact classes", () => {
  renderWithUiKit(
    <Tabs defaultValue="one">
      <TabsList>
        <TabsTrigger value="one">One</TabsTrigger>
        <TabsTrigger value="two">Two</TabsTrigger>
      </TabsList>
      <TabsContent value="one">First</TabsContent>
      <TabsContent value="two">Second</TabsContent>
    </Tabs>,
  );
  const list = screen.getByRole("tablist");
  expect(list.getAttribute("data-slot")).toBe("tabs-list");
  expect(list.className).toContain("inline-flex w-fit items-center justify-center");
  expect(list.className).toContain("gap-1 rounded-md bg-muted p-1");
  const trigger = screen.getByRole("tab", { name: "One" });
  expect(trigger.getAttribute("data-slot")).toBe("tabs-trigger");
  expect(trigger.className).toContain("rounded-sm px-3 py-1.5 text-sm font-medium");
  expect(trigger.className).toContain("data-[active]:bg-surface-elevated data-[active]:text-foreground");
  const content = screen.getByRole("tabpanel");
  expect(content.getAttribute("data-slot")).toBe("tabs-content");
  expect(content.className).toContain("mt-3 flex-1 text-sm text-foreground");
  expect(content.textContent).toBe("First");
});

test("renders Breadcrumb current, linked and plain items with separators", () => {
  renderWithUiKit(
    <Breadcrumb
      items={[{ label: "First", href: "/first" }, { label: "Middle" }, { label: "Current", href: "/current" }]}
    />,
  );
  const nav = screen.getByRole("navigation", { name: "Breadcrumb" });
  expect(nav.getAttribute("data-slot")).toBe("breadcrumb");
  expect(nav.querySelector("ol")?.className).toBe(
    "flex flex-wrap items-center gap-1.5 text-sm wrap-break-word text-muted-foreground sm:gap-2",
  );
  const items = nav.querySelectorAll('li[data-slot="breadcrumb-item"]');
  expect(items).toHaveLength(3);
  expect(items[0]?.className).toBe("inline-flex items-center gap-1.5");
  expect(nav.querySelectorAll('li[data-slot="breadcrumb-separator"]')).toHaveLength(2);
  expect(nav.querySelectorAll('li[data-slot="breadcrumb-separator"] svg')).toHaveLength(2);
  expect(nav.querySelectorAll('[data-slot="breadcrumb-separator"] svg[class~="rtl:-scale-x-100"]')).toHaveLength(
    2,
  );
  const link = screen.getByRole("link", { name: "First" });
  expect(link.getAttribute("href")).toBe("/first");
  expect(link.className).toContain("rounded-sm text-link transition-colors hover:text-link-hover hover:underline");
  const middle = screen.getByText("Middle");
  expect(middle.tagName).toBe("SPAN");
  expect(middle.getAttribute("aria-current")).toBeNull();
  expect(middle.className).toBe("");
  const current = screen.getByText("Current");
  expect(current.tagName).toBe("SPAN");
  expect(current.getAttribute("aria-current")).toBe("page");
  expect(current.className).toBe("font-medium text-foreground");
  expect(screen.queryByRole("link", { name: "Current" })).toBeNull();
});

test("updates Pagination triggers around page boundaries", () => {
  const changes: number[] = [];
  const { rerender } = renderWithUiKit(
    <Pagination onPageChange={(next) => changes.push(next)} page={1} totalPages={3} />,
  );
  const nav = screen.getByRole("navigation", { name: "Pagination" });
  expect(nav.getAttribute("data-slot")).toBe("pagination");
  expect(nav.className).toBe("inline-flex items-center justify-center gap-2");
  const buttons = screen.getAllByRole<HTMLButtonElement>("button");
  expect(buttons[0]?.disabled).toBe(true);
  expect(buttons[1]?.disabled).toBe(false);
  expect(buttons[0]?.className).toContain("border border-border bg-background text-foreground");
  expect(buttons[1]?.className).toContain("border border-border bg-background text-foreground");
  expect(screen.getByText("Page 1 of 3").className).toBe("px-2 text-sm tabular-nums text-muted-foreground");
  expect(screen.getByText("Page 1 of 3").textContent).toBe("Page 1 of 3");
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  rerender(<Pagination onPageChange={(next) => changes.push(next)} page={3} totalPages={3} />);
  const endButtons = screen.getAllByRole<HTMLButtonElement>("button");
  expect(endButtons[0]?.disabled).toBe(false);
  expect(endButtons[1]?.disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Previous" }));
  rerender(<Pagination onPageChange={(next) => changes.push(next)} page={2} totalPages={3} />);
  const middleButtons = screen.getAllByRole<HTMLButtonElement>("button");
  expect(middleButtons[0]?.disabled).toBe(false);
  expect(middleButtons[1]?.disabled).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  expect(changes).toEqual([2, 2, 3]);
});

test("renders ScrollArea, Sidebar and Resizable with classes and split percentages", async () => {
  const restoreWidth = installOffsetWidthStub(1000);
  try {
    renderWithUiKit(
      <div>
        <ScrollArea>Scroll content</ScrollArea>
        <Sidebar label="Deck sidebar">Sidebar content</Sidebar>
        <Resizable end={<div>End panel</div>} start={<div>Start panel</div>} />
        <Resizable defaultSplit={35} end={<div>Second end</div>} start={<div>Second start</div>} />
      </div>,
    );
    const scrollArea = document.querySelector('[data-slot="scroll-area"]');
    expect(scrollArea?.className).toBe("relative overflow-hidden");
    expect(scrollArea?.textContent).toBe("Scroll content");
    expect(screen.getByText("Scroll content").className).toContain("size-full");
    const sidebar = screen.getByRole("complementary", { name: "Deck sidebar" });
    expect(sidebar.getAttribute("data-slot")).toBe("sidebar");
    expect(sidebar.className).toBe(
      "flex w-60 shrink-0 flex-col border-e border-border bg-surface p-4 text-surface-foreground",
    );
    const groups = document.querySelectorAll('[data-slot="resizable"]');
    expect(groups[0]?.className).toContain("flex h-full w-full");
    expect(groups[0]?.className).toContain("rounded-md border border-border");
    const separators = screen.getAllByRole("separator", { name: "Resize panels" });
    expect(separators[0]?.className).toContain("data-[orientation=horizontal]:w-px");
    await waitFor(() => expect(separators[0]?.getAttribute("aria-valuenow")).toBe("50"));
    expect(separators[1]?.getAttribute("aria-valuenow")).toBe("35");
    expect(screen.getByText("Start panel").parentElement?.className).toContain("p-3");
  } finally {
    restoreWidth();
  }
});
