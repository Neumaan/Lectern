// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import {
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";

afterEach(cleanup);

test("renders composable Breadcrumb with separator icon, ellipsis and aria-current page", () => {
  renderWithUiKit(
    <Breadcrumb>
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbLink href="/">Home</BreadcrumbLink>
        </BreadcrumbItem>
        <BreadcrumbSeparator />
        <BreadcrumbItem>
          <BreadcrumbEllipsis />
        </BreadcrumbItem>
        <BreadcrumbSeparator />
        <BreadcrumbItem>
          <BreadcrumbPage>Deck</BreadcrumbPage>
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>,
  );

  expect(screen.getByRole("navigation", { name: "Breadcrumb" }).getAttribute("data-slot")).toBe("breadcrumb");
  expect(screen.getByRole("link", { name: "Home" }).getAttribute("href")).toBe("/");
  expect(document.querySelector('[data-slot="breadcrumb-separator"] svg')).not.toBeNull();
  expect(document.querySelector('[data-slot="breadcrumb-ellipsis"]')?.textContent).toBe("More");
  expect(document.querySelector('[data-slot="breadcrumb-page"]')?.getAttribute("aria-current")).toBe("page");
});

test("renders Breadcrumb entries from items prop with final item as current page", () => {
  renderWithUiKit(
    <Breadcrumb
      items={[{ label: "Workspace", href: "/workspace" }, { label: "Archive" }, { label: "Quarterly Review" }]}
    />,
  );

  expect(screen.getByRole("link", { name: "Workspace" }).getAttribute("href")).toBe("/workspace");
  expect(screen.getByText("Archive").getAttribute("data-slot")).toBeNull();
  expect(screen.getByText("Quarterly Review").getAttribute("aria-current")).toBe("page");
});
