import { ContextMenu as ContextMenuPrimitive } from "@base-ui/react/context-menu";
import { Check, ChevronRight, Circle } from "lucide-react";
import type { ComponentProps } from "react";
import {
  MenuShortcut,
  menuChoiceItemClass,
  menuContentClass,
  menuIndicatorClass,
  menuItemClassName,
  menuLabelClass,
  menuSeparatorClass,
  menuSubTriggerClassName,
  type MenuItemExtraProps,
  type PopupPlacementProps,
  type SubTriggerExtraProps,
} from "./overlay-shared.tsx";
import { cn, overlaySurfaceClass } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/context-menu#api-reference
export const ContextMenu = ContextMenuPrimitive.Root;
export const ContextMenuTrigger = ContextMenuPrimitive.Trigger;
export const ContextMenuGroup = ContextMenuPrimitive.Group;
export const ContextMenuRadioGroup = ContextMenuPrimitive.RadioGroup;
export const ContextMenuSub = ContextMenuPrimitive.SubmenuRoot;

function ContextPopup({
  dataSlot,
  className,
  side,
  align,
  sideOffset,
  ...props
}: ComponentProps<typeof ContextMenuPrimitive.Popup> & PopupPlacementProps & { dataSlot: string }) {
  return (
    <ContextMenuPrimitive.Portal>
      <ContextMenuPrimitive.Positioner align={align} side={side} sideOffset={sideOffset}>
        <ContextMenuPrimitive.Popup
          className={cn(menuContentClass, overlaySurfaceClass, className)}
          data-slot={dataSlot}
          {...props}
        />
      </ContextMenuPrimitive.Positioner>
    </ContextMenuPrimitive.Portal>
  );
}

export function ContextMenuContent({
  sideOffset = 0,
  ...props
}: ComponentProps<typeof ContextMenuPrimitive.Popup> & PopupPlacementProps) {
  return <ContextPopup dataSlot="context-menu-content" sideOffset={sideOffset} {...props} />;
}

export function ContextMenuSubContent({
  side = "right",
  align = "start",
  sideOffset = 2,
  ...props
}: ComponentProps<typeof ContextMenuPrimitive.Popup> & PopupPlacementProps) {
  return (
    <ContextPopup
      align={align}
      dataSlot="context-menu-sub-content"
      side={side}
      sideOffset={sideOffset}
      {...props}
    />
  );
}

export function ContextMenuLabel({ className, ...props }: ComponentProps<typeof ContextMenuPrimitive.GroupLabel>) {
  return (
    <ContextMenuPrimitive.GroupLabel
      className={cn(menuLabelClass, className)}
      data-slot="context-menu-label"
      {...props}
    />
  );
}

export function ContextMenuItem({
  className,
  variant = "default",
  inset = false,
  ...props
}: ComponentProps<typeof ContextMenuPrimitive.Item> & MenuItemExtraProps) {
  return (
    <ContextMenuPrimitive.Item
      className={menuItemClassName(variant, inset, className)}
      data-inset={inset ? "" : undefined}
      data-slot="context-menu-item"
      data-variant={variant}
      {...props}
    />
  );
}

export function ContextMenuCheckboxItem({
  className,
  children,
  ...props
}: ComponentProps<typeof ContextMenuPrimitive.CheckboxItem>) {
  return (
    <ContextMenuPrimitive.CheckboxItem
      className={cn(menuChoiceItemClass, className)}
      data-slot="context-menu-checkbox-item"
      {...props}
    >
      <ContextMenuPrimitive.CheckboxItemIndicator className={menuIndicatorClass}>
        <Check aria-hidden="true" className="size-3.5" />
      </ContextMenuPrimitive.CheckboxItemIndicator>
      {children}
    </ContextMenuPrimitive.CheckboxItem>
  );
}

export function ContextMenuRadioItem({
  className,
  children,
  ...props
}: ComponentProps<typeof ContextMenuPrimitive.RadioItem>) {
  return (
    <ContextMenuPrimitive.RadioItem
      className={cn(menuChoiceItemClass, className)}
      data-slot="context-menu-radio-item"
      {...props}
    >
      <ContextMenuPrimitive.RadioItemIndicator className={menuIndicatorClass}>
        <Circle aria-hidden="true" className="size-2 fill-current" />
      </ContextMenuPrimitive.RadioItemIndicator>
      {children}
    </ContextMenuPrimitive.RadioItem>
  );
}

export function ContextMenuSeparator({
  className,
  ...props
}: ComponentProps<typeof ContextMenuPrimitive.Separator>) {
  return (
    <ContextMenuPrimitive.Separator
      className={cn(menuSeparatorClass, className)}
      data-slot="context-menu-separator"
      {...props}
    />
  );
}

export function ContextMenuShortcut(props: ComponentProps<"span">) {
  return <MenuShortcut dataSlot="context-menu-shortcut" {...props} />;
}

export function ContextMenuSubTrigger({
  className,
  inset = false,
  children,
  ...props
}: ComponentProps<typeof ContextMenuPrimitive.SubmenuTrigger> & SubTriggerExtraProps) {
  return (
    <ContextMenuPrimitive.SubmenuTrigger
      className={menuSubTriggerClassName(inset, className)}
      data-inset={inset ? "" : undefined}
      data-slot="context-menu-sub-trigger"
      {...props}
    >
      {children}
      <ChevronRight aria-hidden="true" className="ms-auto size-4 text-muted-foreground rtl:-scale-x-100" />
    </ContextMenuPrimitive.SubmenuTrigger>
  );
}
