import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  Drawer,
  DrawerContent,
  DrawerTitle,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectRoot,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "../index.ts";

const formats = ["PowerPoint", "PDF", "PNG images"].map((label) => ({ value: label, label }));
const sections = ["Introduction", "Revenue by region", "Customer wins", "Hiring plan"];

function SlidePicker(props: { defaultOpen?: boolean; presentation?: "popover" | "sheet" }) {
  return (
    <SelectRoot defaultValue="14" {...props}>
      <SelectTrigger aria-label="Start from slide">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {sections.map((section, group) => (
          <SelectGroup key={section}>
            {group > 0 && <SelectSeparator />}
            <SelectLabel>{section}</SelectLabel>
            {Array.from({ length: 8 }, (_, index) => String(group * 8 + index + 1)).map((slide) => (
              <SelectItem disabled={slide === "12"} key={slide} value={slide}>
                Slide {slide}
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </SelectRoot>
  );
}

const args = { defaultValue: "PDF", items: formats, label: "Export format" };
const meta = { title: "Select", component: Select, args } satisfies Meta<typeof Select>;
export default meta;
type Story = StoryObj<typeof meta>;

export const PhoneSheet: Story = { args: { defaultOpen: true, presentation: "sheet" } };
export const Popover: Story = { args: { defaultOpen: true, presentation: "popover" } };
export const FollowsDevice: Story = {};
export const LongPhoneSheet: Story = { render: () => <SlidePicker defaultOpen presentation="sheet" /> };
export const LongPopover: Story = { render: () => <SlidePicker defaultOpen presentation="popover" /> };
export const InvalidField: Story = {
  render: () => (
    <Field className="max-w-sm" invalid name="format">
      <FieldLabel>Export format</FieldLabel>
      <Select items={formats} label="Choose a format" />
      <FieldDescription>Guests download the deck in this format.</FieldDescription>
      <FieldError match>Choose a format before you publish.</FieldError>
    </Field>
  ),
};
export const InsideDialog: Story = {
  render: () => (
    <Dialog defaultOpen>
      <DialogContent>
        <DialogTitle className="mb-4">Export Quarterly review</DialogTitle>
        <Select {...args} />
      </DialogContent>
    </Dialog>
  ),
};
export const InsideDrawer: Story = {
  render: () => (
    <Drawer defaultOpen>
      <DrawerContent>
        <DrawerTitle className="mb-4">Present Quarterly review</DrawerTitle>
        <SlidePicker />
      </DrawerContent>
    </Drawer>
  ),
};
