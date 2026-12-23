import { TriangleAlert } from "lucide-react";
import { useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
  Button,
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "../index.ts";

export function ModalDialogs() {
  return (
    <>
      <Dialog>
        <DialogTrigger render={<Button>Open dialog</Button>} />
        <DialogContent showCloseButton>
          <DialogHeader>
            <DialogTitle>Share settings</DialogTitle>
            <DialogDescription>Manage Guest permissions.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4">
            <DialogClose render={<Button variant="outline">Cancel</Button>} />
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Sheet>
        <SheetTrigger render={<Button variant="outline">Open sheet</Button>} />
        <SheetContent showCloseButton>
          <SheetHeader>
            <SheetTitle>Inspector</SheetTitle>
            <SheetDescription>Inspect slide properties.</SheetDescription>
          </SheetHeader>
          <SheetFooter className="mt-4">
            <SheetClose render={<Button variant="outline">Done</Button>} />
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  );
}

export function ConfirmAndDrawer() {
  return (
    <>
      <AlertDialog>
        <AlertDialogTrigger render={<Button variant="destructive">Revoke</Button>} />
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia>
              <TriangleAlert aria-hidden="true" />
            </AlertDialogMedia>
            <AlertDialogTitle>Revoke share link?</AlertDialogTitle>
            <AlertDialogDescription>Guests will lose access immediately.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-4">
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive">Revoke access</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Drawer>
        <DrawerTrigger render={<Button variant="secondary">Open drawer</Button>} />
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>Slide notes</DrawerTitle>
            <DrawerDescription>Presenter notes for the current slide.</DrawerDescription>
          </DrawerHeader>
          <DrawerFooter className="mt-4">
            <DrawerClose render={<Button variant="outline">Close</Button>} />
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    </>
  );
}

function DropdownExample() {
  const [showGrid, setShowGrid] = useState(true);
  const [density, setDensity] = useState("comfortable");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline">Menu</Button>} />
      <DropdownMenuContent>
        <DropdownMenuGroup>
          <DropdownMenuLabel>Slide</DropdownMenuLabel>
          <DropdownMenuItem>
            Duplicate
            <DropdownMenuShortcut>Ctrl+D</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuCheckboxItem checked={showGrid} onCheckedChange={setShowGrid}>
            Show grid
          </DropdownMenuCheckboxItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup onValueChange={setDensity} value={density}>
          <DropdownMenuRadioItem value="compact">Compact</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="comfortable">Comfortable</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive">Delete</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ContextMenuExample() {
  const [pinned, setPinned] = useState(false);
  return (
    <ContextMenu>
      <ContextMenuTrigger className="rounded-md border border-dashed border-border px-3 py-2 text-sm">
        Right-click area
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuGroup>
          <ContextMenuLabel>Selection</ContextMenuLabel>
          <ContextMenuItem>
            Inspect
            <ContextMenuShortcut>Ctrl+I</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuCheckboxItem checked={pinned} onCheckedChange={setPinned}>
            Pin layer
          </ContextMenuCheckboxItem>
        </ContextMenuGroup>
        <ContextMenuSeparator />
        <ContextMenuItem variant="destructive">Remove</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

export function MenuOverlays() {
  return (
    <>
      <DropdownExample />
      <ContextMenuExample />
      <Popover>
        <PopoverTrigger render={<Button variant="ghost">Popover</Button>} />
        <PopoverContent>
          <PopoverHeader>
            <PopoverTitle>Quick settings</PopoverTitle>
            <PopoverDescription>Adjust deck defaults.</PopoverDescription>
          </PopoverHeader>
        </PopoverContent>
      </Popover>
      <HoverCard>
        <HoverCardTrigger render={<Button variant="link">Preview</Button>} />
        <HoverCardContent>Published revision 1</HoverCardContent>
      </HoverCard>
      <Tooltip>
        <TooltipTrigger render={<Button variant="outline">Hover help</Button>} />
        <TooltipContent>Keyboard shortcut: Ctrl+K</TooltipContent>
      </Tooltip>
    </>
  );
}
