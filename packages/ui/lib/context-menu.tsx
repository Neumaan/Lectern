import { MenuContextTrigger } from "@ui-sdk/react/menu";
import type { ComponentProps } from "react";
import {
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
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "./dropdown-menu.tsx";

// Source: https://ui-sdk.dev/docs/react/components/menu#context-menu
export function ContextMenu(props: Omit<ComponentProps<typeof DropdownMenu>, "presentation">) {
  return <DropdownMenu {...props} presentation="popover" />;
}

export const ContextMenuTrigger = MenuContextTrigger;
export const ContextMenuGroup = DropdownMenuGroup;
export const ContextMenuRadioGroup = DropdownMenuRadioGroup;
export const ContextMenuSub = DropdownMenuSub;

export function ContextMenuContent(props: ComponentProps<typeof DropdownMenuContent>) {
  return <DropdownMenuContent align="start" data-slot="context-menu-content" sideOffset={0} {...props} />;
}

export function ContextMenuSubContent(props: ComponentProps<typeof DropdownMenuSubContent>) {
  return <DropdownMenuSubContent data-slot="context-menu-sub-content" {...props} />;
}

export function ContextMenuLabel(props: ComponentProps<typeof DropdownMenuLabel>) {
  return <DropdownMenuLabel data-slot="context-menu-label" {...props} />;
}

export function ContextMenuItem(props: ComponentProps<typeof DropdownMenuItem>) {
  return <DropdownMenuItem data-slot="context-menu-item" {...props} />;
}

export function ContextMenuCheckboxItem(props: ComponentProps<typeof DropdownMenuCheckboxItem>) {
  return <DropdownMenuCheckboxItem data-slot="context-menu-checkbox-item" {...props} />;
}

export function ContextMenuRadioItem(props: ComponentProps<typeof DropdownMenuRadioItem>) {
  return <DropdownMenuRadioItem data-slot="context-menu-radio-item" {...props} />;
}

export function ContextMenuSeparator(props: ComponentProps<typeof DropdownMenuSeparator>) {
  return <DropdownMenuSeparator data-slot="context-menu-separator" {...props} />;
}

export function ContextMenuShortcut(props: ComponentProps<"span">) {
  return <DropdownMenuShortcut data-slot="context-menu-shortcut" {...props} />;
}

export function ContextMenuSubTrigger(props: ComponentProps<typeof DropdownMenuSubTrigger>) {
  return <DropdownMenuSubTrigger data-slot="context-menu-sub-trigger" {...props} />;
}
