// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Spinner } from "../../index.ts";
import { publishedLabels, renderWithUiKit } from "../ui-kit.tsx";

afterEach(cleanup);

test("refuses to render a labelled component outside UiKitProvider", () => {
  expect(() => render(<Spinner />)).toThrow(
    "Render the UI kit inside UiKitProvider with the published labels and localization.",
  );
});

test("announces the published loading label, and a caller's label over it", () => {
  renderWithUiKit(
    <div>
      <Spinner />
      <Spinner label="Loading decks" />
    </div>,
    { labels: publishedLabels({ loading: "Chargement" }) },
  );
  expect(screen.getAllByRole("status").map((node) => node.textContent)).toEqual(["Chargement", "Loading decks"]);
});
