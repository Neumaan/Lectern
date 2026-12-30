import type { Meta, StoryObj } from "@storybook/react-vite";
import { FilePlus2, Palette } from "lucide-react";
import { userEvent } from "storybook/test";
import * as Kit from "../index.ts";

const run = () => undefined;
const formats = ["PowerPoint", "PDF", "PNG images"].map((label) => ({ id: label, label, onSelect: run }));
const items: Kit.CommandItem[] = [
  { id: "new", label: "New deck", shortcut: "mod+e", onSelect: run },
  { id: "export", label: "Export", keywords: ["download"], items: formats },
  { id: "publish", label: "Publish deck", onSelect: () => new Promise((resolve) => setTimeout(resolve, 5000)) },
];

const args = { items, label: "Deck commands" };
const meta = { title: "Command/States", component: Kit.Command, args } satisfies Meta<typeof Kit.Command>;
export default meta;
type Story = StoryObj<typeof meta>;

export const GroupsIconsAndShortcuts: Story = {
  render: () => (
    <Kit.CommandRoot label="Workspace commands">
      <Kit.CommandInput />
      <Kit.CommandList>
        <Kit.CommandGroup heading="Deck">
          <Kit.CommandEntry label="New deck" shortcut="mod+e">
            <FilePlus2 aria-hidden="true" className="size-4" />
            <Kit.CommandItemText />
            <Kit.CommandShortcut />
          </Kit.CommandEntry>
        </Kit.CommandGroup>
        <Kit.CommandSeparator />
        <Kit.CommandGroup heading="Slide">
          <Kit.CommandEntry label="Change theme">
            <Palette aria-hidden="true" className="size-4" />
            <Kit.CommandItemText />
          </Kit.CommandEntry>
        </Kit.CommandGroup>
      </Kit.CommandList>
    </Kit.CommandRoot>
  ),
};

const typed = (keys: string): Story => ({
  play: ({ canvas }) => userEvent.type(canvas.getByRole("combobox"), keys),
});
export const MatchingLetters = typed("deck");
export const ExportPage = typed("export{Enter}");
export const SlowCommand = typed("publish{Enter}");
export const NoResults = typed("invoice");

export const InDialog: Story = {
  render: (args) => <Kit.CommandDialog {...args} trigger={<Kit.Button variant="outline">Commands</Kit.Button>} />,
  play: ({ canvas }) => userEvent.click(canvas.getByRole("button", { name: "Commands" })),
};
