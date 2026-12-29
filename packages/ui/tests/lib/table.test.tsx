// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "../../index.ts";

afterEach(cleanup);

test("renders composable Table sections with semantic tags and slots", () => {
  render(
    <Table>
      <TableCaption>Metrics</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>Metric</TableHead>
          <TableHead scope="col">Value</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow>
          <TableCell>Slides</TableCell>
          <TableCell>12</TableCell>
        </TableRow>
      </TableBody>
      <TableFooter>
        <TableRow>
          <TableCell>Total</TableCell>
          <TableCell>12</TableCell>
        </TableRow>
      </TableFooter>
    </Table>,
  );
  expect(screen.getByText("Metrics").getAttribute("data-slot")).toBe("table-caption");
  expect(document.querySelector('[data-slot="table-header"]')?.tagName).toBe("THEAD");
  expect(document.querySelector('[data-slot="table-body"]')?.tagName).toBe("TBODY");
  expect(document.querySelector('[data-slot="table-footer"]')?.tagName).toBe("TFOOT");
  expect(screen.getByRole("columnheader", { name: "Metric" }).getAttribute("scope")).toBe("col");
  expect(screen.getByText("Slides").getAttribute("data-slot")).toBe("table-cell");
});

test("lets a keyboard user focus the scroll area of a wide table", () => {
  render(
    <Table>
      <TableBody>
        <TableRow>
          <TableCell>Wide</TableCell>
        </TableRow>
      </TableBody>
    </Table>,
  );
  const scrollArea = screen.getByRole("table").parentElement;
  scrollArea?.focus();
  expect(document.activeElement).toBe(scrollArea);
});
