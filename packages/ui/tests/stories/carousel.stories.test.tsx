// @vitest-environment jsdom
import { cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselThumbnail,
  createCarouselController,
} from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("marks only the thumbnail of the page the shared controller shows", async () => {
  const deck = createCarouselController();
  renderWithUiKit(
    <>
      <Carousel controller={deck} label="Slides">
        <CarouselContent>
          <CarouselItem>Revenue</CarouselItem>
        </CarouselContent>
      </Carousel>
      {["Revenue", "Hiring"].map((title, index) => (
        <CarouselThumbnail controller={deck} key={title} page={index + 1}>
          {title}
        </CarouselThumbnail>
      ))}
    </>,
  );
  await waitFor(() => expect(screen.getByRole("button", { pressed: true }).textContent).toBe("Revenue"));
  expect(screen.getByRole("button", { pressed: false }).textContent).toBe("Hiring");
});
