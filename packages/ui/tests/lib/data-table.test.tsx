// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { DataTable } from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";

afterEach(cleanup);

test("renders custom cells, filters rows by search query and displays empty state", async () => {
  const user = userEvent.setup();
  renderWithUiKit(
    <DataTable
      caption="Slide decks"
      columns={[
        { key: "title", label: "Title", cell: (deck) => <strong>{deck.title}</strong> },
        { key: "owner", label: "Owner" },
      ]}
      emptyText="No decks match"
      filterPlaceholder="Find deck"
      rowKey={(deck) => deck.slug}
      rows={[
        { slug: "q1-plan", title: "Roadmap", owner: "Maya" },
        { slug: "q2-sync", title: "Briefing", owner: "Devon" },
      ]}
    />,
  );
  expect(screen.getByText("Roadmap").tagName).toBe("STRONG");
  const search = screen.getByRole("searchbox", { name: "Find deck" });
  await user.type(search, "devon");
  expect(screen.queryByText("Roadmap")).toBeNull();
  expect(screen.getByText("Briefing").tagName).toBe("STRONG");
  await user.clear(search);
  await user.type(search, "nonexistent");
  expect(screen.getByText("No decks match").textContent).toBe("No decks match");
});

test("uses rowKey callback values for selection change notifications", async () => {
  const user = userEvent.setup();
  let chosen: string[] = [];
  renderWithUiKit(
    <DataTable
      caption="Templates"
      columns={[{ key: "heading", label: "Heading" }]}
      onSelectionChange={(keys) => {
        chosen = Array.from(keys);
      }}
      rowKey={(tpl) => tpl.code}
      rows={[
        { code: "tpl-pitch", heading: "Pitch" },
        { code: "tpl-retro", heading: "Retro" },
      ]}
      selectable
    />,
  );
  await user.click(screen.getByRole("checkbox", { name: "Select row tpl-retro" }));
  expect(chosen).toEqual(["tpl-retro"]);
});
