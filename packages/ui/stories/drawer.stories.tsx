import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState, type ComponentProps } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
  Button,
  DatePicker,
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerTitle,
  DrawerTrigger,
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
  Slider,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "../index.ts";

const slideTitles = ["Q4 review", "Revenue by region", "Customer wins", "Hiring plan", "Risks", "Next steps"];

function SlideEditor({ children, ...props }: ComponentProps<typeof Drawer>) {
  const [index, setIndex] = useState(0);
  return (
    <main className="flex min-h-[80dvh] flex-col items-center justify-center gap-4">
      <h1 className="text-xl font-semibold">{slideTitles[index]}</h1>
      <Button onClick={() => setIndex((index + 1) % slideTitles.length)}>Next slide</Button>
      <Drawer {...props}>
        <DrawerTrigger render={<Button variant="secondary">Edit slide</Button>} />
        <DrawerContent>
          <DrawerTitle>Slide settings</DrawerTitle>
          <Slider aria-label="Text size" className="my-4" defaultValue={[40]} />
          {children}
          <DrawerClose render={<Button variant="outline">Done</Button>} />
        </DrawerContent>
      </Drawer>
    </main>
  );
}

const meta = { title: "Drawer/States", component: SlideEditor } satisfies Meta<typeof SlideEditor>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Moves one finger down from the middle of an element, by most of the drawer so it closes at any speed. */
async function swipeDown(target: Element, drawer: HTMLElement) {
  const { left, top, width, height } = target.getBoundingClientRect();
  const touchAt = (step: number) =>
    new Touch({
      identifier: 1,
      target,
      clientX: left + width / 2,
      clientY: top + height / 2 + drawer.offsetHeight * step * 0.1,
    });
  const send = (type: string, touch: Touch, touches: Touch[]) =>
    target.dispatchEvent(
      new TouchEvent(type, { bubbles: true, cancelable: true, changedTouches: [touch], touches }),
    );
  send("touchstart", touchAt(0), [touchAt(0)]);
  for (let step = 1; step <= 8; step += 1) {
    await new Promise(requestAnimationFrame);
    send("touchmove", touchAt(step), [touchAt(step)]);
  }
  send("touchend", touchAt(8), []);
}

const resting = { modalAbove: 0.25, snapPoints: [0.25, 0.5, 0.9] };
export const Bottom: Story = {};
export const SwipeToClose: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole("button", { name: "Edit slide" });
    await userEvent.click(trigger);
    const drawer = await canvas.findByRole("dialog", { name: "Slide settings" }, { timeout: 5000 });
    const bottomGap = () => Math.round(window.innerHeight - drawer.getBoundingClientRect().bottom);
    await waitFor(() => expect(bottomGap()).toBe(0));
    const control = drawer.querySelector('[data-slot="slider"] > *');
    if (control === null) throw new Error("The drawer has no slider to swipe on.");
    await swipeDown(control, drawer);
    await expect(bottomGap()).toBe(0);
    await swipeDown(within(drawer).getByRole("heading", { name: "Slide settings" }), drawer);
    await waitFor(() => expect(drawer).not.toBeInTheDocument());
    await expect(trigger).toHaveFocus();
  },
};
export const RightSide: Story = { args: { direction: "right" } };
export const EditFromTop: Story = { args: { ...resting, direction: "top" } };
export const LongContent: Story = {
  args: {
    children: (
      <ol className="mb-4 min-h-0 flex-1 overflow-y-auto">
        {Array.from({ length: 30 }, (_, index) => (
          <li key={index}>
            <Button className="h-11" variant="ghost">{`${index + 1}. ${slideTitles[index % 6]}`}</Button>
          </li>
        ))}
      </ol>
    ),
  },
};
export const EditBesideSlide: Story = {
  args: resting,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const nextSlide = canvas.getByRole("button", { name: "Next slide" });
    await userEvent.click(canvas.getByRole("button", { name: "Edit slide" }));
    const drawer = await canvas.findByRole("dialog", { name: "Slide settings" }, { timeout: 5000 });
    const expectRest = (share: number, pageTakesPresses: boolean) =>
      waitFor(async () => {
        await expect(drawer.getBoundingClientRect().top / window.innerHeight).toBeCloseTo(1 - share, 2);
        const { left, top } = nextSlide.getBoundingClientRect();
        await expect(nextSlide.contains(document.elementFromPoint(left + 8, top + 8))).toBe(pageTakesPresses);
        await expect(drawer.getAttribute("aria-modal")).toBe(pageTakesPresses ? null : "true");
        const pageOverflow = getComputedStyle(document.documentElement).overflowY;
        await expect(pageOverflow).toBe(pageTakesPresses ? "visible" : "hidden");
      });
    await expectRest(0.25, true);
    within(drawer).getByRole("button", { name: "Resize drawer" }).focus();
    await userEvent.keyboard("{ArrowUp}");
    await expectRest(0.5, false);
    await userEvent.keyboard("{Home}");
    await expectRest(0.25, true);
  },
};

function PopupTriggers() {
  const [day, setDay] = useState(18);
  return (
    <div className="mb-4 flex flex-wrap gap-2">
      <Popover>
        <PopoverTrigger render={<Button variant="outline">Theme</Button>} />
        <PopoverContent>
          <PopoverTitle>Slide theme</PopoverTitle>
          <Button className="mt-3" variant="outline">
            Use Lectern Default
          </Button>
        </PopoverContent>
      </Popover>
      <Dialog>
        <DialogTrigger render={<Button variant="outline">Delete slide</Button>} />
        <DialogContent showCloseButton>
          <DialogTitle>Delete this slide?</DialogTitle>
        </DialogContent>
      </Dialog>
      <Tooltip>
        <TooltipTrigger render={<Button variant="outline">Help</Button>} />
        <TooltipContent>Changes save as you make them.</TooltipContent>
      </Tooltip>
      <DatePicker month={12} onSelectDay={setDay} selectedDay={day} year={2026} />
    </div>
  );
}

export const PopupsInside: Story = {
  args: { children: <PopupTriggers /> },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Edit slide" }));
    const drawer = await canvas.findByRole("dialog", { name: "Slide settings" }, { timeout: 5000 });
    await userEvent.click(within(drawer).getByRole("button", { name: "Theme" }));
    const choice = await canvas.findByRole("button", { name: "Use Lectern Default" });
    await waitFor(async () => {
      const { left, top } = choice.getBoundingClientRect();
      await expect(choice.contains(document.elementFromPoint(left + 8, top + 8))).toBe(true);
    });
    await userEvent.click(choice);
    await expect(drawer).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(choice).not.toBeInTheDocument());
    await expect(drawer).toBeVisible();
    await userEvent.click(within(drawer).getByRole("button", { name: "Dec 18, 2026" }));
    const calendar = await canvas.findByRole("grid");
    await waitFor(() => expect(calendar.getBoundingClientRect().width).toBeGreaterThan(220));
    await userEvent.click(within(calendar).getByRole("button", { name: "Dec 10, 2026" }));
    await expect(await within(drawer).findByRole("button", { name: "Dec 10, 2026" })).toBeVisible();
  },
};
