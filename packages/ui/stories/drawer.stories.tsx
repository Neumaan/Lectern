import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState, type ComponentProps } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { Button, Drawer, DrawerClose, DrawerContent, DrawerTitle, DrawerTrigger, Slider } from "../index.ts";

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
          <Slider aria-label="Text size" className="my-4" data-drawer-no-drag defaultValue={[40]} />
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

const resting = { modalAbove: 0.25, snapPoints: [0.25, 0.5, 0.9] };
export const Bottom: Story = {};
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
    const drawer = await canvas.findByRole("dialog", { name: "Slide settings" });
    const expectRest = (share: number, pageTakesPresses: boolean) =>
      waitFor(async () => {
        await expect(drawer.getBoundingClientRect().top / window.innerHeight).toBeCloseTo(1 - share, 2);
        const { left, top } = nextSlide.getBoundingClientRect();
        await expect(nextSlide.contains(document.elementFromPoint(left + 8, top + 8))).toBe(pageTakesPresses);
        await expect(drawer.getAttribute("aria-modal")).toBe(pageTakesPresses ? null : "true");
      });
    await expectRest(0.25, true);
    within(drawer).getByRole("button", { name: "Resize drawer" }).focus();
    await userEvent.keyboard("{ArrowUp}");
    await expectRest(0.5, false);
    await userEvent.keyboard("{Home}");
    await expectRest(0.25, true);
  },
};
