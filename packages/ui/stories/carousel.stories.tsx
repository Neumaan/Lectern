import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  CarouselThumbnail,
  createCarouselController,
  useCarousel,
  type CarouselProps,
} from "../index.ts";

const slides = [
  "Quarterly review",
  "Revenue",
  "New customers",
  "Renewals",
  "Product launches",
  "Support load",
  "Hiring",
  "Costs",
  "Risks",
  "Next quarter",
  "Decisions needed",
  "Thank you",
];

function PageControls() {
  const { index, total } = useCarousel();
  return (
    <div className="flex items-center justify-between text-sm tabular-nums">
      <CarouselPrevious />
      <output>{`Page ${index + 1} of ${total}`}</output>
      <CarouselNext />
    </div>
  );
}

function DeckCarousel({ slideClass = "basis-full", ...props }: CarouselProps & { slideClass?: string }) {
  return (
    <Carousel {...props}>
      <CarouselContent>
        {slides.map((title) => (
          <CarouselItem className={slideClass} key={title}>
            <div className="grid aspect-video place-items-center rounded-sm bg-muted p-2 text-center">{title}</div>
          </CarouselItem>
        ))}
      </CarouselContent>
      <PageControls />
    </Carousel>
  );
}

function DeckWithThumbnails() {
  const [deck] = useState(createCarouselController);
  return (
    <div className="grid gap-3">
      <DeckCarousel controller={deck} label="Slides" />
      <Carousel dragFree label="Thumbnails" slidesPerPage="auto">
        <CarouselContent>
          {slides.map((title, index) => (
            <CarouselItem className="basis-32 p-1" key={title}>
              <CarouselThumbnail className="h-16 text-xs" controller={deck} page={index + 1}>
                {title}
              </CarouselThumbnail>
            </CarouselItem>
          ))}
        </CarouselContent>
      </Carousel>
    </div>
  );
}

const meta = {
  title: "Carousel",
  component: DeckCarousel,
  args: { label: "Slides" },
  decorators: [(Story) => <div className="max-w-xl">{Story()}</div>],
} satisfies Meta<typeof DeckCarousel>;
export default meta;
type Story = StoryObj<typeof meta>;

async function expectPage(canvasElement: HTMLElement, text: string) {
  await waitFor(() => expect(within(canvasElement).getByRole("status")).toHaveTextContent(text));
}

async function pressInSlides(canvasElement: HTMLElement, key: string) {
  const region = within(canvasElement).getByRole("region", { name: "Slides" });
  region.querySelector<HTMLElement>('[data-slot="carousel-viewport"]')?.focus();
  await userEvent.keyboard(`{${key}}`);
}

/** Waits for rest, when UI SDK turns snapping back on. Before that, a drag springs back to where it came from. */
async function restingViewport(canvasElement: HTMLElement) {
  const viewport = canvasElement.querySelector('[data-slot="carousel-viewport"]');
  if (viewport === null) throw new Error("The carousel has no viewport.");
  await waitFor(() => expect(getComputedStyle(viewport).scrollSnapType).toBe("x mandatory"));
  return viewport;
}

/** Drags the slides with a mouse, by a share of their width. Past half turns the page at any speed. */
async function dragSlides(canvasElement: HTMLElement, share: number) {
  const viewport = await restingViewport(canvasElement);
  const { left, top, width, height } = viewport.getBoundingClientRect();
  const send = (type: string, step: number) =>
    viewport.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        buttons: type === "pointerup" ? 0 : 1,
        clientX: left + width / 2 + (width * share * step) / 8,
        clientY: top + height / 2,
        isPrimary: true,
        pointerId: 1,
        pointerType: "mouse",
      }),
    );
  send("pointerdown", 0);
  for (let step = 1; step <= 8; step += 1) {
    await new Promise(requestAnimationFrame);
    send("pointermove", step);
  }
  send("pointerup", 8);
}

export const ButtonsDragAndSwipe: Story = {
  play: async ({ canvasElement }) => {
    const button = (name: string) => within(canvasElement).getByRole("button", { name });
    await expectPage(canvasElement, "Page 1 of 12");
    await userEvent.click(button("Next"));
    await expectPage(canvasElement, "Page 2 of 12");
    await userEvent.click(button("Previous"));
    await expectPage(canvasElement, "Page 1 of 12");
    await dragSlides(canvasElement, -0.6);
    await expectPage(canvasElement, "Page 2 of 12");
    await dragSlides(canvasElement, 0.6);
    await expectPage(canvasElement, "Page 1 of 12");
    // A finger scrolls the slides through the browser, so this is what a swipe does.
    const viewport = await restingViewport(canvasElement);
    viewport.scrollBy({ left: viewport.clientWidth });
    await expectPage(canvasElement, "Page 2 of 12");
    await expect(await within(canvasElement).findByRole("group", { name: "2 of 12" })).toBeVisible();
  },
};

export const ThumbnailStrip: Story = {
  render: () => <DeckWithThumbnails />,
  play: async ({ canvasElement }) => {
    const strip = within(within(canvasElement).getByRole("region", { name: "Thumbnails" }));
    await expectPage(canvasElement, "Page 1 of 12");
    await waitFor(() => expect(strip.queryByRole("button", { name: "Thank you" })).toBeNull());
    await userEvent.click(strip.getByRole("button", { name: "Revenue" }));
    await expectPage(canvasElement, "Page 2 of 12");
    await pressInSlides(canvasElement, "End");
    await expectPage(canvasElement, "Page 12 of 12");
    // A thumbnail outside the strip's view is hidden from this query.
    await expect(await strip.findByRole("button", { name: "Thank you", pressed: true })).toBeVisible();
  },
};

export const SeveralPerPage: Story = {
  args: { dragFree: true, slideClass: "basis-1/3 p-2", slidesPerPage: 3 },
  play: async ({ canvasElement }) => {
    await expectPage(canvasElement, "Page 1 of 4");
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Next" }));
    await expectPage(canvasElement, "Page 2 of 4");
    await expect(await within(canvasElement).findByRole("group", { name: "6 of 12" })).toBeVisible();
  },
};

export const Vertical: Story = {
  args: { orientation: "vertical" },
  play: async ({ canvasElement }) => {
    await expectPage(canvasElement, "Page 1 of 12");
    await pressInSlides(canvasElement, "ArrowRight");
    await pressInSlides(canvasElement, "ArrowDown");
    await expectPage(canvasElement, "Page 2 of 12");
    await expect(await within(canvasElement).findByRole("group", { name: "2 of 12" })).toBeVisible();
  },
};

export const RightToLeft: Story = {
  decorators: [(Story) => <div dir="rtl">{Story()}</div>],
  play: async ({ canvasElement }) => {
    await expectPage(canvasElement, "Page 1 of 12");
    await pressInSlides(canvasElement, "ArrowLeft");
    await pressInSlides(canvasElement, "ArrowLeft");
    await expectPage(canvasElement, "Page 3 of 12");
    await pressInSlides(canvasElement, "ArrowRight");
    await expectPage(canvasElement, "Page 2 of 12");
  },
};
