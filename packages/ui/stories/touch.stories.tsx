import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import {
  Button,
  Carousel,
  CarouselThumbnail,
  createCarouselController,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Pagination,
} from "../index.ts";

const touchSize = 44;
const buttonSizes = ["sm", "default", "lg", "icon-sm", "icon", "icon-lg"] as const;
const slides = ["Quarterly review", "Revenue", "Next steps"];
const controller = createCarouselController();

function TouchControls() {
  return (
    <div className="flex max-w-sm flex-col items-start gap-4">
      {buttonSizes.map((size) => (
        <Button aria-label={`Publish, ${size}`} key={size} size={size}>
          P
        </Button>
      ))}
      <Pagination onPageChange={() => undefined} page={2} totalPages={3} />
      <Carousel
        controller={controller}
        items={slides.map((slide) => (
          <p key={slide}>{slide}</p>
        ))}
        label="Slides"
      />
      <div className="flex gap-2">
        {slides.map((slide, index) => (
          <CarouselThumbnail aria-label={slide} controller={controller} key={slide} page={index} />
        ))}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline" />}>Deck actions</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem>Rename</DropdownMenuItem>
          <DropdownMenuItem>Duplicate</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/** Lists each control below the touch size, so a failure names what to fix. */
function tooSmall(controls: HTMLElement[]) {
  return controls
    .map((control) => ({ name: control.ariaLabel ?? control.textContent, box: control.getBoundingClientRect() }))
    .filter(({ box }) => box.width < touchSize || box.height < touchSize)
    .map(({ name, box }) => `${name}: ${Math.round(box.width)} by ${Math.round(box.height)}`);
}

// Only the phone project in `tooling/storybook` runs this tag, because a mouse gets the compact sizes.
const meta = { title: "Touch", component: TouchControls, tags: ["phone", "!test"] } satisfies Meta;
export default meta;

export const TouchSizes: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    await expect(matchMedia("(pointer: coarse)").matches).toBe(true);
    const buttons = within(canvasElement).getAllByRole("button");
    await expect(buttons.length).toBeGreaterThanOrEqual(buttonSizes.length + slides.length);
    await expect(tooSmall(buttons)).toEqual([]);
    within(canvasElement).getByRole("button", { name: "Deck actions" }).focus();
    await userEvent.keyboard("{Enter}");
    const rows = await within(document.body).findAllByRole("menuitem");
    await expect(rows).toHaveLength(2);
    await expect(tooSmall(rows)).toEqual([]);
  },
};
