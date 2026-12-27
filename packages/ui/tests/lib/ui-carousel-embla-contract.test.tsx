// @vitest-environment jsdom
import { screen } from "@testing-library/dom";
import { cleanup, fireEvent } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Carousel } from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";
import { installSlideLayoutStub } from "../../../../tests/fakes/jsdom-layout.ts";

installJsdomObservers();
afterEach(cleanup);

function navButton(name: "Next" | "Previous"): HTMLButtonElement {
  return screen.getByRole<HTMLButtonElement>("button", { name });
}

function slideCounter(): string {
  const label = screen.getByText(/\/ \d+\b/u);
  return label.textContent ?? "";
}

test("syncs carousel index from Embla select events during next and previous navigation", () => {
  const restore = installSlideLayoutStub(1000);
  try {
    renderWithUiKit(
      <Carousel
        items={[
          <div key="one">Slide one</div>,
          <div key="two">Slide two</div>,
          <div key="three">Slide three</div>,
        ]}
        label="Deck"
      />,
    );
    expect(slideCounter()).toBe("1 / 3");
    fireEvent.click(navButton("Next"));
    expect(slideCounter()).toBe("3 / 3");
    fireEvent.click(navButton("Previous"));
    expect(slideCounter()).toBe("1 / 3");
  } finally {
    restore();
  }
});

test("clamps the carousel index within a two-slide deck", () => {
  const restore = installSlideLayoutStub(1000);
  try {
    renderWithUiKit(
      <Carousel items={[<div key="one">Slide one</div>, <div key="two">Slide two</div>]} label="Deck" />,
    );
    fireEvent.click(navButton("Next"));
    expect(slideCounter()).toBe("2 / 2");
    expect(navButton("Next").disabled).toBe(true);
    fireEvent.click(navButton("Previous"));
    expect(slideCounter()).toBe("1 / 2");
    expect(navButton("Previous").disabled).toBe(true);
  } finally {
    restore();
  }
});
