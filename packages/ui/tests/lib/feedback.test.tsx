// @vitest-environment jsdom
import { screen } from "@testing-library/dom";
import { cleanup } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Alert, Empty, Progress, Skeleton, Spinner } from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";

afterEach(cleanup);

test("announces destructive alerts as alert and status feedback as status", () => {
  renderWithUiKit(
    <div>
      <Alert title="Load failed" variant="destructive">
        Try again.
      </Alert>
      <Alert title="Saved" variant="success" />
      <Empty description="No decks yet." title="Empty" />
      <Progress label="Export" value={40} />
      <Skeleton />
      <Spinner label="Loading decks" />
    </div>,
  );
  expect(screen.getByRole("alert").textContent).toContain("Load failed");
  expect(
    screen
      .getAllByRole("status")
      .map((node) => node.textContent)
      .join(" "),
  ).toContain("Loading decks");
  expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("40");
});
