import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { Menubar as MenubarPrimitive } from "@base-ui/react/menubar";
import type { ComponentProps } from "react";
import {
  MenuShortcut,
  SharedMenuCheckboxItem,
  SharedMenuItem,
  SharedMenuRadioItem,
  type MenuItemExtraProps,
  type PopupPlacementProps,
  menuContentClass,
  menuSeparatorClass,
} from "./overlay-shared.tsx";
import { layeredPortal } from "./popup-layer.tsx";
import { cn, focusRingClass, overlaySurfaceClass } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/menubar#api-reference
// Source: https://base-ui.com/react/components/menubar#api-reference
export function Menubar({ className, ...props }: ComponentProps<typeof MenubarPrimitive>) {
  return (
    <MenubarPrimitive
      className={cn(
        "flex h-9 items-center gap-1 rounded-md border border-border bg-background p-1 shadow-xs",
        className,
      )}
      data-slot="menubar"
      {...props}
    />
  );
}

export const MenubarMenu = MenuPrimitive.Root;
export const MenubarRadioGroup = MenuPrimitive.RadioGroup;

export function MenubarTrigger({ className, ...props }: ComponentProps<typeof MenuPrimitive.Trigger>) {
  return (
    <MenuPrimitive.Trigger
      className={cn(
        "flex items-center rounded-sm px-2 py-1 text-sm font-medium whitespace-nowrap text-foreground outline-none select-none",
        "hover:bg-accent hover:text-accent-foreground data-[popup-open]:bg-accent data-[popup-open]:text-accent-foreground",
        "disabled:pointer-events-none disabled:text-disabled-foreground data-[disabled]:pointer-events-none data-[disabled]:text-disabled-foreground",
        focusRingClass,
        className,
      )}
      data-slot="menubar-trigger"
      {...props}
    />
  );
}

const MenubarPortal = layeredPortal(MenuPrimitive.Portal);

export function MenubarContent({
  className,
  align = "start",
  side = "bottom",
  sideOffset = 6,
  ...props
}: ComponentProps<typeof MenuPrimitive.Popup> & PopupPlacementProps) {
  return (
    <MenubarPortal>
      <MenuPrimitive.Positioner align={align} side={side} sideOffset={sideOffset}>
        <MenuPrimitive.Popup
          className={cn(menuContentClass, overlaySurfaceClass, className)}
          data-slot="menubar-content"
          {...props}
        />
      </MenuPrimitive.Positioner>
    </MenubarPortal>
  );
}

export function MenubarItem(props: ComponentProps<typeof MenuPrimitive.Item> & MenuItemExtraProps) {
  return <SharedMenuItem dataSlot="menubar-item" {...props} />;
}

export function MenubarSeparator({ className, ...props }: ComponentProps<typeof MenuPrimitive.Separator>) {
  return (
    <MenuPrimitive.Separator
      className={cn(menuSeparatorClass, className)}
      data-slot="menubar-separator"
      {...props}
    />
  );
}

export function MenubarShortcut(props: ComponentProps<"span">) {
  return <MenuShortcut dataSlot="menubar-shortcut" {...props} />;
}

export function MenubarCheckboxItem(props: ComponentProps<typeof MenuPrimitive.CheckboxItem>) {
  return <SharedMenuCheckboxItem dataSlot="menubar-checkbox-item" {...props} />;
}

export function MenubarRadioItem(props: ComponentProps<typeof MenuPrimitive.RadioItem>) {
  return <SharedMenuRadioItem dataSlot="menubar-radio-item" {...props} />;
}
