// @vitest-environment jsdom
import { screen } from "@testing-library/dom";
import { cleanup } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { DataTable, Marker } from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";

afterEach(cleanup);

test("sorts DataTable numerically and textually with aria-sort and authorship Markers", async () => {
  const user = userEvent.setup();
  renderWithUiKit(
    <div>
      <DataTable
        caption="Artifacts"
        columns={[
          { key: "name", label: "Name" },
          { key: "count", label: "Count" },
        ]}
        rows={[
          { name: "Zulu", count: 10 },
          { name: "Alpha", count: 2 },
        ]}
      />
      <Marker author="ai">AI text</Marker>
      <Marker author="guest">Guest text</Marker>
    </div>,
  );
  expect(screen.getAllByRole("cell")[0]?.textContent).toBe("Alpha");
  await user.click(screen.getByRole("button", { name: "Count" }));
  expect(screen.getAllByRole("cell")[1]?.textContent).toBe("2");
  await user.click(screen.getByRole("button", { name: "Count" }));
  expect(screen.getAllByRole("cell")[1]?.textContent).toBe("10");
  expect(screen.getByRole("columnheader", { name: "Count" }).getAttribute("aria-sort")).toBe("descending");
});
