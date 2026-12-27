// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { AspectRatio, Badge, Breadcrumb, Card, Carousel, DataTable, Trace, Typography } from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("renders Data Navigation and Recipes catalog primitives through root export", async () => {
  const user = userEvent.setup();
  renderWithUiKit(
    <div>
      <Breadcrumb items={[{ label: "Workspace", href: "#workspace" }, { label: "Q4 Review" }]} />
      <Badge>Manual publishing</Badge>
      <Card>
        <Typography variant="h3">Revision history</Typography>
      </Card>
      <AspectRatio ratio={16 / 9}>
        <span>Slide frame</span>
      </AspectRatio>
      <DataTable
        caption="Artifact catalog"
        columns={[
          { key: "key", label: "Key" },
          { key: "label", label: "Label" },
        ]}
        rows={[{ key: "slides", label: "Slides" }]}
      />
      <Carousel items={[<div key="1">First frame</div>, <div key="2">Second frame</div>]} label="Frames" />
      <Trace steps={[{ id: "1", label: "Validate settings", status: "done" }]} />
    </div>,
  );
  expect(screen.getByRole("navigation", { name: "Breadcrumb" }).textContent).toContain("Q4 Review");
  expect(screen.getByRole("link", { name: "Workspace" }).getAttribute("href")).toBe("#workspace");
  expect(screen.getByRole("table", { name: "Artifact catalog" }).textContent).toContain("Slides");
  expect(screen.getByRole("list", { name: "Trace" }).textContent).toBe("Validate settingsdone");
  await user.click(screen.getByRole("button", { name: "Next" }));
  expect(screen.getByText("2 / 2").textContent).toBe("2 / 2");
});
