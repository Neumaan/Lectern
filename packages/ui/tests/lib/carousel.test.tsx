// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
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

test("names the carousel, says where each slide is and keeps a name the caller gives", async () => {
  renderWithUiKit(
    <Carousel label="Quarterly review" orientation="vertical">
      <CarouselContent>
        <CarouselItem>Revenue</CarouselItem>
        <CarouselItem>Hiring</CarouselItem>
        <CarouselItem aria-label="Closing slide">Next steps</CarouselItem>
      </CarouselContent>
      <CarouselPrevious />
      <CarouselNext>Forward</CarouselNext>
    </Carousel>,
  );
  const carousel = screen.getByRole("region", { name: "Quarterly review" });
  expect(carousel.getAttribute("aria-roledescription")).toBe("carousel");
  expect(carousel.getAttribute("data-orientation")).toBe("vertical");
  expect((await screen.findByRole("group", { name: "1 of 3" })).textContent).toBe("Revenue");
  expect(screen.getByRole("group", { name: "2 of 3" }).textContent).toBe("Hiring");
  expect(screen.getByRole("group", { name: "Closing slide" }).textContent).toBe("Next steps");
  expect(screen.getByRole("button", { name: "Forward" }).getAttribute("data-slot")).toBe("carousel-next");
});

test("keeps Previous focusable on the first page and reports the page from 0", async () => {
  function Position() {
    const { index, orientation, canScrollPrev } = useCarousel();
    return <output>{`${index} ${orientation} ${canScrollPrev}`}</output>;
  }
  const user = userEvent.setup();
  renderWithUiKit(
    <Carousel label="Quarterly review">
      <CarouselPrevious />
      <Position />
    </Carousel>,
  );
  const previous = screen.getByRole("button", { name: "Previous" });
  await user.click(previous);
  previous.focus();
  expect(document.activeElement).toBe(previous);
  expect(previous.getAttribute("aria-disabled")).toBe("true");
  expect(screen.getByRole("status").textContent).toBe("0 horizontal false");
});

test("throws when useCarousel is called outside Carousel", () => {
  function OrphanConsumer() {
    useCarousel();
    return null;
  }
  expect(() => renderWithUiKit(<OrphanConsumer />)).toThrow("useCarousel must be used within a <Carousel />");
});
