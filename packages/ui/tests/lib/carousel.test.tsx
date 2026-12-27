// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  useCarousel,
} from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("renders composable Carousel parts with orientation and keyboard listener", () => {
  renderWithUiKit(
    <Carousel label="Composable deck" orientation="horizontal">
      <CarouselContent>
        <CarouselItem>First slide</CarouselItem>
        <CarouselItem>Second slide</CarouselItem>
      </CarouselContent>
      <CarouselPrevious />
      <CarouselNext />
    </Carousel>,
  );
  const carousel = screen.getByRole("region", { name: "Composable deck" });
  expect(carousel.getAttribute("aria-roledescription")).toBe("carousel");
  expect(carousel.getAttribute("data-orientation")).toBe("horizontal");
  expect(document.querySelectorAll('[data-slot="carousel-item"]')).toHaveLength(2);
  expect(screen.getByText("First slide").getAttribute("aria-roledescription")).toBe("slide");
  fireEvent.keyDown(carousel, { key: "ArrowRight" });
  expect(document.querySelector('[data-slot="carousel-content"]')?.tagName).toBe("DIV");
});

test("throws when useCarousel is called outside Carousel", () => {
  function OrphanConsumer() {
    useCarousel();
    return null;
  }
  expect(() => renderWithUiKit(<OrphanConsumer />)).toThrow("useCarousel must be used within a <Carousel />");
});
