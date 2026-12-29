// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { DataTable } from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";

afterEach(cleanup);

const columns = [
  { key: "name", label: "Name" },
  { key: "count", label: "Count" },
] as const;

const rows = [
  { name: "Zulu", count: 10 },
  { name: "Alpha", count: 2 },
];

test("renders DataTable caption, shared header and cell controls with aria-sort states", () => {
  renderWithUiKit(<DataTable caption="Artifacts" columns={columns} rows={rows} />);
  expect(screen.getByText("Artifacts").classList.contains("sr-only")).toBe(true);
  expect(screen.getByText("Artifacts").getAttribute("data-slot")).toBe("table-caption");
  expect(screen.getByRole("table").className).toBe("w-full border-collapse text-start text-sm");
  const name = screen.getByRole("columnheader", { name: "Name" });
  expect(name.getAttribute("data-slot")).toBe("table-head");
  expect(name.closest("thead")?.getAttribute("data-slot")).toBe("table-header");
  const sort = screen.getByRole("button", { name: "Name" });
  expect(sort.getAttribute("data-slot")).toBe("button");
  expect(sort.className).toContain("focus-visible:outline-ring");
  expect(name.getAttribute("aria-sort")).toBe("ascending");
  expect(screen.getByRole("columnheader", { name: "Count" }).getAttribute("aria-sort")).toBe("none");
  const cell = screen.getByRole("cell", { name: "Alpha" });
  expect(cell.getAttribute("data-slot")).toBe("table-cell");
  expect(cell.className).toContain("tabular-nums");
  expect(cell.closest("tr")?.hasAttribute("data-state")).toBe(false);
  expect(cell.closest("tr")?.getAttribute("data-slot")).toBe("table-row");
  expect(cell.closest("tbody")?.getAttribute("data-slot")).toBe("table-body");
});

test("toggles sorting between ascending, descending and unsorted columns", () => {
  renderWithUiKit(<DataTable caption="Artifacts" columns={columns} rows={rows} />);
  fireEvent.click(screen.getByRole("button", { name: "Count" }));
  expect(screen.getByRole("columnheader", { name: "Count" }).getAttribute("aria-sort")).toBe("ascending");
  expect(screen.getByRole("columnheader", { name: "Name" }).getAttribute("aria-sort")).toBe("none");
  expect(
    screen
      .getAllByRole("cell")
      .map((cell) => cell.textContent)
      .slice(0, 2),
  ).toEqual(["Alpha", "2"]);
  fireEvent.click(screen.getByRole("button", { name: "Count" }));
  expect(screen.getByRole("columnheader", { name: "Count" }).getAttribute("aria-sort")).toBe("descending");
  expect(
    screen
      .getAllByRole("cell")
      .map((cell) => cell.textContent)
      .slice(0, 2),
  ).toEqual(["Zulu", "10"]);
});

test("renders an empty DataTable without columns or rows", () => {
  const { rerender } = renderWithUiKit(<DataTable caption="Nothing" columns={[]} rows={[]} emptyText="No rows" />);
  expect(screen.getByRole("table")).not.toBeNull();
  expect(screen.queryAllByRole("columnheader")).toHaveLength(0);
  expect(screen.queryAllByRole("cell")).toHaveLength(0);
  expect(screen.getByText("Nothing").textContent).toBe("Nothing");
  rerender(<DataTable caption="Nothing" columns={columns} rows={[]} />);
  expect(screen.queryAllByRole("cell")).toHaveLength(0);
  rerender(<DataTable caption="Nothing" columns={columns} rows={[]} emptyText="No rows" />);
  expect(screen.getByRole("cell", { name: "No rows" }).getAttribute("colspan")).toBe("2");
});

test("recomputes DataTable columns and supports a custom rowKey function", () => {
  const { rerender } = renderWithUiKit(
    <DataTable caption="Artifacts" columns={columns} rowKey={(row) => row.name} rows={rows} />,
  );
  expect(screen.getByRole("button", { name: "Name" })).not.toBeNull();
  rerender(
    <DataTable
      caption="Artifacts"
      columns={[
        { key: "count", label: "Total" },
        { key: "name", label: "Title" },
      ]}
      rowKey={(row) => row.name}
      rows={rows}
    />,
  );
  expect(screen.getByRole("button", { name: "Total" })).not.toBeNull();
  expect(screen.getByRole("button", { name: "Title" })).not.toBeNull();
  expect(screen.queryByRole("button", { name: "Count" })).toBeNull();
});
