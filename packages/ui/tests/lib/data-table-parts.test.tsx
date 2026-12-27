// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { DataTable } from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";

afterEach(cleanup);

function readChecked(name: string): boolean {
  const control = screen.getByRole("checkbox", { name });
  if (!(control instanceof HTMLInputElement)) throw new Error(`Expected checkbox input for ${name}`);
  return control.checked;
}

test("cycles sorting aria-sort headers across DataTable columns", async () => {
  const user = userEvent.setup();
  renderWithUiKit(
    <DataTable
      caption="Releases"
      columns={[
        { key: "label", label: "Release" },
        { key: "commits", label: "Commits" },
      ]}
      rows={[
        { label: "v2", commits: 40 },
        { label: "v1", commits: 15 },
      ]}
    />,
  );
  const releaseHeader = screen.getByRole("columnheader", { name: "Release" });
  const commitsHeader = screen.getByRole("columnheader", { name: "Commits" });
  expect(releaseHeader.getAttribute("aria-sort")).toBe("ascending");
  expect(commitsHeader.getAttribute("aria-sort")).toBe("none");
  await user.click(screen.getByRole("button", { name: "Commits" }));
  expect(commitsHeader.getAttribute("aria-sort")).toBe("ascending");
  expect(releaseHeader.getAttribute("aria-sort")).toBe("none");
  await user.click(screen.getByRole("button", { name: "Commits" }));
  expect(commitsHeader.getAttribute("aria-sort")).toBe("descending");
  expect(screen.getAllByRole("cell")[1]?.textContent).toBe("40");
});

test("supports select-all, row checkboxes and Previous/Next pagination", async () => {
  const user = userEvent.setup();
  renderWithUiKit(
    <DataTable
      caption="Contributors"
      columns={[{ key: "handle", label: "Handle" }]}
      pageSize={2}
      rowKey={(entry) => entry.id}
      rows={[
        { id: "p1", handle: "Ada" },
        { id: "p2", handle: "Grace" },
        { id: "p3", handle: "Linus" },
      ]}
      selectable
    />,
  );
  expect(screen.getByText("Page 1 of 2").textContent).toBe("Page 1 of 2");
  expect(screen.getByRole("button", { name: "Previous" }).hasAttribute("disabled")).toBe(true);
  await user.click(screen.getByRole("checkbox", { name: "Select all rows" }));
  expect(readChecked("Select row p1")).toBe(true);
  expect(readChecked("Select row p2")).toBe(true);
  expect(screen.getByRole("checkbox", { name: "Select row p1" }).closest("tr")?.getAttribute("data-state")).toBe(
    "selected",
  );
  await user.click(screen.getByRole("checkbox", { name: "Select row p2" }));
  expect(readChecked("Select all rows")).toBe(false);
  await user.click(screen.getByRole("button", { name: "Next" }));
  expect(screen.getByText("Page 2 of 2").textContent).toBe("Page 2 of 2");
  expect(screen.getByRole("button", { name: "Next" }).hasAttribute("disabled")).toBe(true);
  expect(screen.getByText("Linus").textContent).toBe("Linus");
  await user.click(screen.getByRole("button", { name: "Previous" }));
  expect(screen.getByText("Ada").textContent).toBe("Ada");
});
