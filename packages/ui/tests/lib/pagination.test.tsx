// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";

afterEach(cleanup);

test("renders composable Pagination with aria-current link and ellipsis", () => {
  renderWithUiKit(
    <Pagination>
      <PaginationContent>
        <PaginationItem>
          <PaginationPrevious href="#prev" />
        </PaginationItem>
        <PaginationItem>
          <PaginationLink href="#1" isActive>
            1
          </PaginationLink>
        </PaginationItem>
        <PaginationItem>
          <PaginationEllipsis />
        </PaginationItem>
        <PaginationItem>
          <PaginationNext href="#next" />
        </PaginationItem>
      </PaginationContent>
    </Pagination>,
  );

  expect(screen.getByRole("navigation", { name: "Pagination" }).getAttribute("data-slot")).toBe("pagination");
  expect(screen.getByRole("link", { name: "1" }).getAttribute("aria-current")).toBe("page");
  expect(screen.getByRole("link", { name: "Go to previous page" }).getAttribute("href")).toBe("#prev");
  expect(screen.getByRole("link", { name: "Go to next page" }).getAttribute("href")).toBe("#next");
  expect(document.querySelectorAll('nav svg[class~="rtl:-scale-x-100"]')).toHaveLength(2);
  expect(document.querySelector('[data-slot="pagination-ellipsis"]')?.textContent).toBe("More pages");
});

test("invokes onPageChange in controlled Pagination mode", async () => {
  const user = userEvent.setup();
  const onPageChange = vi.fn<(next: number) => void>();
  renderWithUiKit(<Pagination onPageChange={onPageChange} page={1} totalPages={3} />);

  expect(screen.getByRole("button", { name: "Previous" }).hasAttribute("disabled")).toBe(true);
  expect(screen.getByRole("button", { name: "Next" }).getAttribute("data-slot")).toBe("button");
  expect(screen.getByText("Page 1 of 3").tagName).toBe("SPAN");

  await user.click(screen.getByRole("button", { name: "Next" }));
  expect(onPageChange).toHaveBeenCalledWith(2);
});
