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

test("renders DataTable caption, header and cell classes with aria-sort states", () => {
  renderWithUiKit(<DataTable caption="Artifacts" columns={columns} rows={rows} />);
  expect(screen.getByText("Artifacts").className).toBe("sr-only");
  expect(screen.getByRole("table").className).toBe("w-full border-collapse text-start text-sm");
  const headers = screen.getAllByRole("columnheader");
  expect(headers[0]?.className).toBe("border-b border-border px-3 py-2 text-start font-medium text-foreground");
  expect(headers[0]?.closest("thead")?.className).toBe("bg-surface");
  expect(screen.getByRole("button", { name: "Name" }).className).toBe(
    "rounded-sm hover:underline outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
  );
  expect(headers[0]?.getAttribute("aria-sort")).toBe("ascending");
  expect(headers[1]?.getAttribute("aria-sort")).toBe("none");
  expect(screen.getAllByRole("cell")[0]?.textContent).toBe("Alpha");
  expect(screen.getAllByRole("cell")[0]?.className).toBe("px-3 py-2 tabular-nums text-foreground");
  expect(screen.getAllByRole("cell")[0]?.closest("tr")?.className).toBe("border-b border-border last:border-b-0");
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
  renderWithUiKit(<DataTable caption="Nothing" columns={[]} rows={[]} />);
  expect(screen.getByRole("table")).not.toBeNull();
  expect(screen.queryAllByRole("columnheader")).toHaveLength(0);
  expect(screen.queryAllByRole("cell")).toHaveLength(0);
  expect(screen.getByText("Nothing").textContent).toBe("Nothing");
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
