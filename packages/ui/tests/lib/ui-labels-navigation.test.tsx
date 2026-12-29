// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import {
  Breadcrumb,
  BreadcrumbEllipsis,
  Carousel,
  Dialog,
  DialogContent,
  DialogTitle,
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationNext,
  PaginationPrevious,
  Resizable,
  Sheet,
  SheetContent,
  SheetTitle,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from "../../index.ts";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";
import { markedLabels, publishedLocalization, renderWithUiKit } from "../ui-kit.tsx";

installJsdomObservers();
afterEach(cleanup);

function slotText(slot: string) {
  return document.querySelector(`[data-slot="${slot}"]`)?.textContent;
}

test("names breadcrumbs and their hidden hint with the published labels", () => {
  renderWithUiKit(
    <div>
      <Breadcrumb items={[{ label: "Workspace", href: "#workspace" }, { label: "Q4 Review" }]} />
      <BreadcrumbEllipsis />
    </div>,
    { labels: markedLabels },
  );
  expect(screen.getByRole("navigation", { name: "breadcrumb: Breadcrumb" }).textContent).toContain("Q4 Review");
  expect(slotText("breadcrumb-ellipsis")).toBe("more: More");
});

test("names both pagination forms, their steps and their page count with the published labels", () => {
  renderWithUiKit(
    <div>
      <Pagination onPageChange={() => undefined} page={2} totalPages={5} />
      <Pagination>
        <PaginationContent>
          <PaginationItem>
            <PaginationPrevious href="#previous" />
          </PaginationItem>
          <PaginationItem>
            <PaginationEllipsis />
          </PaginationItem>
          <PaginationItem>
            <PaginationNext href="#next" />
          </PaginationItem>
        </PaginationContent>
      </Pagination>
    </div>,
    { labels: markedLabels },
  );
  expect(screen.getAllByRole("navigation", { name: "pagination: Pagination" })).toHaveLength(2);
  expect(screen.getByRole("button", { name: "previous: Previous" }).textContent).toBe("previous: Previous");
  expect(screen.getByRole("button", { name: "next: Next" }).textContent).toBe("next: Next");
  expect(screen.getByText("pageOfTotal: Page 2 of 5").tagName).toBe("SPAN");
  expect(screen.getByRole("link", { name: "previousPage: Go to previous page" }).textContent).toBe(
    "previous: Previous",
  );
  expect(screen.getByRole("link", { name: "nextPage: Go to next page" }).textContent).toBe("next: Next");
  expect(slotText("pagination-ellipsis")).toBe("morePages: More pages");
});

test("names the sidebar toggles and the resize handle with the published labels", () => {
  renderWithUiKit(
    <SidebarProvider>
      <SidebarRail />
      <SidebarTrigger />
      <Resizable end={<p>Notes</p>} start={<p>Slides</p>} />
    </SidebarProvider>,
    { labels: markedLabels },
  );
  const toggles = screen.getAllByRole("button", { name: "toggleSidebar: Toggle Sidebar" });
  expect(toggles.map((toggle) => toggle.getAttribute("data-slot"))).toEqual(["sidebar-rail", "sidebar-trigger"]);
  expect(toggles[0]?.getAttribute("title")).toBe("toggleSidebar: Toggle Sidebar");
  expect(screen.getByRole("separator", { name: "resizePanels: Resize panels" }).tagName).toBe("DIV");
});

test("names the dialog and sheet close buttons with the published label", () => {
  renderWithUiKit(
    <div>
      <Dialog defaultOpen>
        <DialogContent showCloseButton>
          <DialogTitle>Rename deck</DialogTitle>
        </DialogContent>
      </Dialog>
      <Sheet defaultOpen>
        <SheetContent showCloseButton>
          <SheetTitle>Deck details</SheetTitle>
        </SheetContent>
      </Sheet>
    </div>,
    { labels: markedLabels },
  );
  expect(screen.getAllByRole("button", { name: "close: Close", hidden: true })).toHaveLength(2);
});

test("describes the carousel, its slides and its steps with the published labels", async () => {
  renderWithUiKit(<Carousel items={[<p key="1">First frame</p>, <p key="2">Second frame</p>]} label="Frames" />, {
    labels: markedLabels,
    localization: publishedLocalization({ locale: "hi-IN-u-nu-deva" }),
  });
  expect(screen.getByRole("region", { name: "Frames" }).getAttribute("aria-roledescription")).toBe(
    "carousel: carousel",
  );
  const slides = document.querySelectorAll('[data-slot="carousel-item"]');
  expect([...slides].map((slide) => slide.getAttribute("aria-roledescription"))).toEqual([
    "slide: slide",
    "slide: slide",
  ]);
  const second = await screen.findByRole("group", { name: "slidePosition: २ of २" });
  expect(second.textContent).toBe("Second frame");
  expect(screen.getByRole("button", { name: "previous: Previous" }).getAttribute("data-slot")).toBe(
    "carousel-previous",
  );
  expect(screen.getByRole("button", { name: "next: Next" }).getAttribute("data-slot")).toBe("carousel-next");
});

test("writes the page count in the configured locale's digits", () => {
  renderWithUiKit(<Pagination onPageChange={() => undefined} page={2} totalPages={5} />, {
    localization: publishedLocalization({ locale: "hi-IN-u-nu-deva" }),
  });
  expect(screen.getByText("Page २ of ५").tagName).toBe("SPAN");
});
