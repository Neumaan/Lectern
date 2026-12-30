import type { Meta, StoryObj } from "@storybook/react-vite";
import { Copy, Download, FileText, Image, Pencil, Presentation, Trash2 } from "lucide-react";
import type { ComponentProps } from "react";
import {
  Button,
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
  Dialog,
  DialogContent,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "../index.ts";

const duplicateDeck = () => new Promise<void>((resolve) => setTimeout(resolve, 2000));

function ExportSubmenu({ defaultOpen }: { defaultOpen: boolean }) {
  return (
    <DropdownMenuSub defaultOpen={defaultOpen}>
      <DropdownMenuSubTrigger>
        <Download aria-hidden="true" className="size-4" />
        Export
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuItem>
          <Presentation aria-hidden="true" className="size-4" />
          PowerPoint
        </DropdownMenuItem>
        <DropdownMenuItem>
          <FileText aria-hidden="true" className="size-4" />
          PDF
        </DropdownMenuItem>
        <DropdownMenuItem>
          <Image aria-hidden="true" className="size-4" />
          PNG images
        </DropdownMenuItem>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

function DeckActions({
  submenuOpen = false,
  ...props
}: ComponentProps<typeof DropdownMenu> & { submenuOpen?: boolean }) {
  return (
    <DropdownMenu {...props}>
      <DropdownMenuTrigger render={<Button variant="outline">Deck actions</Button>} />
      <DropdownMenuContent>
        <DropdownMenuGroup>
          <DropdownMenuLabel>Quarterly review</DropdownMenuLabel>
          <DropdownMenuItem>
            <Pencil aria-hidden="true" className="size-4" />
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={duplicateDeck}>
            <Copy aria-hidden="true" className="size-4" />
            Duplicate
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <ExportSubmenu defaultOpen={submenuOpen} />
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive">
          <Trash2 aria-hidden="true" className="size-4" />
          Delete deck
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const meta = { title: "DropdownMenu", component: DeckActions } satisfies Meta<typeof DeckActions>;
export default meta;
type Story = StoryObj<typeof meta>;

export const FollowsDevice: Story = {};
export const Popover: Story = { args: { defaultOpen: true, presentation: "popover" } };
export const PhoneSheet: Story = { args: { defaultOpen: true, presentation: "sheet" } };
export const PhoneSheetSubmenu: Story = { args: { ...PhoneSheet.args, submenuOpen: true } };

export const LongPhoneSheet: Story = {
  render: () => (
    <DropdownMenu defaultOpen presentation="sheet">
      <DropdownMenuTrigger render={<Button variant="outline">Go to slide</Button>} />
      <DropdownMenuContent>
        <DropdownMenuRadioGroup defaultValue="3">
          {Array.from({ length: 30 }, (_, index) => String(index + 1)).map((slide) => (
            <DropdownMenuRadioItem key={slide} value={slide}>
              Slide {slide}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
};

export const SlideContextMenu: Story = {
  render: () => (
    <ContextMenu>
      <ContextMenuTrigger
        render={
          <button className="aspect-video w-60 rounded-lg border border-border bg-surface-elevated" type="button">
            Slide 3: Revenue by region
          </button>
        }
      />
      <ContextMenuContent>
        <ContextMenuItem>
          Duplicate slide
          <ContextMenuShortcut>Ctrl+D</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem>Hide from guests</ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem variant="destructive">Delete slide</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  ),
};

export const InsideDialog: Story = {
  render: () => (
    <Dialog defaultOpen>
      <DialogContent>
        <DialogTitle className="mb-4">Share Quarterly review</DialogTitle>
        <DeckActions />
      </DialogContent>
    </Dialog>
  ),
};
