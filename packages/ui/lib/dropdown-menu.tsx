import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { ChevronRight } from "lucide-react";
import type { ComponentProps } from "react";
import {
  MenuShortcut,
  SharedMenuCheckboxItem,
  SharedMenuItem,
  SharedMenuRadioItem,
  type MenuItemExtraProps,
  type PopupPlacementProps,
  type SubTriggerExtraProps,
  menuContentClass,
  menuLabelClass,
  menuSeparatorClass,
  menuSubTriggerClassName,
} from "./overlay-shared.tsx";
import { cn, overlaySurfaceClass } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/dropdown-menu#api-reference
export const DropdownMenu = MenuPrimitive.Root;
export const DropdownMenuTrigger = MenuPrimitive.Trigger;
export const DropdownMenuGroup = MenuPrimitive.Group;
export const DropdownMenuRadioGroup = MenuPrimitive.RadioGroup;
export const DropdownMenuSub = MenuPrimitive.SubmenuRoot;

function DropdownPopup({
  dataSlot,
  className,
  side,
  align,
  sideOffset,
  ...props
}: ComponentProps<typeof MenuPrimitive.Popup> & PopupPlacementProps & { dataSlot: string }) {
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Positioner align={align} side={side} sideOffset={sideOffset}>
        <MenuPrimitive.Popup
          className={cn(menuContentClass, overlaySurfaceClass, className)}
          data-slot={dataSlot}
          {...props}
        />
      </MenuPrimitive.Positioner>
    </MenuPrimitive.Portal>
  );
}

export function DropdownMenuContent({
  sideOffset = 6,
  ...props
}: ComponentProps<typeof MenuPrimitive.Popup> & PopupPlacementProps) {
  return <DropdownPopup dataSlot="dropdown-menu-content" sideOffset={sideOffset} {...props} />;
}

export function DropdownMenuSubContent({
  side = "right",
  align = "start",
  sideOffset = 2,
  ...props
}: ComponentProps<typeof MenuPrimitive.Popup> & PopupPlacementProps) {
  return (
    <DropdownPopup
      align={align}
      dataSlot="dropdown-menu-sub-content"
      side={side}
      sideOffset={sideOffset}
      {...props}
    />
  );
}

export function DropdownMenuLabel({ className, ...props }: ComponentProps<typeof MenuPrimitive.GroupLabel>) {
  return (
    <MenuPrimitive.GroupLabel
      className={cn(menuLabelClass, className)}
      data-slot="dropdown-menu-label"
      {...props}
    />
  );
}

export function DropdownMenuItem(props: ComponentProps<typeof MenuPrimitive.Item> & MenuItemExtraProps) {
  return <SharedMenuItem dataSlot="dropdown-menu-item" {...props} />;
}

export function DropdownMenuCheckboxItem(props: ComponentProps<typeof MenuPrimitive.CheckboxItem>) {
  return <SharedMenuCheckboxItem dataSlot="dropdown-menu-checkbox-item" {...props} />;
}

export function DropdownMenuRadioItem(props: ComponentProps<typeof MenuPrimitive.RadioItem>) {
  return <SharedMenuRadioItem dataSlot="dropdown-menu-radio-item" {...props} />;
}

export function DropdownMenuSeparator({ className, ...props }: ComponentProps<typeof MenuPrimitive.Separator>) {
  return (
    <MenuPrimitive.Separator
      className={cn(menuSeparatorClass, className)}
      data-slot="dropdown-menu-separator"
      {...props}
    />
  );
}

export function DropdownMenuShortcut(props: ComponentProps<"span">) {
  return <MenuShortcut dataSlot="dropdown-menu-shortcut" {...props} />;
}

export function DropdownMenuSubTrigger({
  className,
  inset = false,
  children,
  ...props
}: ComponentProps<typeof MenuPrimitive.SubmenuTrigger> & SubTriggerExtraProps) {
  return (
    <MenuPrimitive.SubmenuTrigger
      className={menuSubTriggerClassName(inset, className)}
      data-inset={inset ? "" : undefined}
      data-slot="dropdown-menu-sub-trigger"
      {...props}
    >
      {children}
      <ChevronRight aria-hidden="true" className="ms-auto size-4 text-muted-foreground rtl:-scale-x-100" />
    </MenuPrimitive.SubmenuTrigger>
  );
}
