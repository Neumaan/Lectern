import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuItemIndicator,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuSub,
  MenuSubTrigger,
  MenuTrigger,
} from "@ui-sdk/react/menu";
import { renderElement, type RenderProp } from "@ui-sdk/react/primitive";
import type { ClassValue } from "clsx";
import { Check, ChevronRight, Circle, Loader2 } from "lucide-react";
import { useId, type ComponentProps, type ReactNode } from "react";
import {
  MenuShortcut,
  type MenuItemExtraProps,
  type SubTriggerExtraProps,
  menuChoiceItemClass,
  menuContentClass,
  menuIndicatorClass,
  menuItemClassName,
  menuLabelClass,
  menuSeparatorClass,
} from "./overlay-shared.tsx";
import { useUiLabels } from "./ui-kit.tsx";
import { cn, overlaySurfaceClass } from "./utils.ts";

type PartProps<P> = Omit<P, "children"> & { children?: ReactNode; "data-slot"?: string };
type PartStyle<S> = {
  className: string | ((state: S) => string | undefined) | undefined;
  render: RenderProp<S> | undefined;
};

/** Merges the caller's class, and names the slot at render time because UI SDK overrides a `data-slot` prop. */
function styled<S>(slot: string, { className, render }: PartStyle<S>, base: (state: S) => ClassValue) {
  return {
    className: (state: S) => cn(base(state), typeof className === "function" ? className(state) : className),
    render: (props: Record<string, unknown>, state: S) =>
      renderElement("div", { ...props, "data-slot": slot }, render, state),
  };
}

// Source: https://ui-sdk.dev/docs/react/components/menu#api-reference
export function DropdownMenu(props: ComponentProps<typeof Menu>) {
  const labels = useUiLabels();
  return <Menu pendingAnnouncement={labels.loading} {...props} />;
}

export const DropdownMenuTrigger = MenuTrigger;
export const DropdownMenuGroup = MenuGroup;
export const DropdownMenuRadioGroup = MenuRadioGroup;
export const DropdownMenuSub = MenuSub;

export function DropdownMenuContent({
  align = "center",
  className,
  children,
  "data-slot": slot = "dropdown-menu-content",
  onKeyDown,
  render,
  sideOffset = 6,
  ...props
}: PartProps<ComponentProps<typeof MenuContent>>) {
  return (
    <MenuContent
      {...styled(slot, { className, render }, () => [
        menuContentClass,
        overlaySurfaceClass,
        "max-h-(--available-height) outline-none",
      ])}
      align={align}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        // A Base UI dialog around the menu would close on the same Escape.
        if (event.key === "Escape") event.stopPropagation();
      }}
      sideOffset={sideOffset}
      {...props}
    >
      {children}
    </MenuContent>
  );
}

export function DropdownMenuSubContent(props: ComponentProps<typeof DropdownMenuContent>) {
  return (
    <DropdownMenuContent
      align="start"
      alignOffset={0}
      data-slot="dropdown-menu-sub-content"
      sideOffset={2}
      {...props}
    />
  );
}

export function DropdownMenuLabel({
  className,
  "data-slot": slot = "dropdown-menu-label",
  render,
  ...props
}: PartProps<ComponentProps<typeof MenuGroupLabel>>) {
  return <MenuGroupLabel {...styled(slot, { className, render }, () => menuLabelClass)} {...props} />;
}

export function DropdownMenuItem({
  className,
  children,
  "data-slot": slot = "dropdown-menu-item",
  inset = false,
  render,
  variant = "default",
  ...props
}: PartProps<ComponentProps<typeof MenuItem>> & MenuItemExtraProps) {
  return (
    <MenuItem
      {...styled(slot, { className, render }, ({ pending }) => [
        menuItemClassName(variant, inset),
        pending && "cursor-progress text-muted-foreground",
      ])}
      data-inset={inset ? "" : undefined}
      data-variant={variant}
      {...props}
    >
      {({ pending }) => (
        <>
          {children}
          {pending && <Loader2 aria-hidden="true" className="ms-auto size-4 animate-spin" />}
        </>
      )}
    </MenuItem>
  );
}

function ChoiceIndicator({ children }: { children: ReactNode }) {
  return <MenuItemIndicator className={menuIndicatorClass}>{children}</MenuItemIndicator>;
}

export function DropdownMenuCheckboxItem({
  className,
  children,
  "data-slot": slot = "dropdown-menu-checkbox-item",
  render,
  value,
  ...props
}: PartProps<Omit<ComponentProps<typeof MenuCheckboxItem>, "value">> & { value?: string }) {
  const id = useId();
  return (
    <MenuCheckboxItem
      {...styled(slot, { className, render }, () => menuChoiceItemClass)}
      value={value ?? id}
      {...props}
    >
      <ChoiceIndicator>
        <Check aria-hidden="true" className="size-3.5" />
      </ChoiceIndicator>
      {children}
    </MenuCheckboxItem>
  );
}

export function DropdownMenuRadioItem({
  className,
  children,
  "data-slot": slot = "dropdown-menu-radio-item",
  render,
  ...props
}: PartProps<ComponentProps<typeof MenuRadioItem>>) {
  return (
    <MenuRadioItem {...styled(slot, { className, render }, () => menuChoiceItemClass)} {...props}>
      <ChoiceIndicator>
        <Circle aria-hidden="true" className="size-2 fill-current" />
      </ChoiceIndicator>
      {children}
    </MenuRadioItem>
  );
}

export function DropdownMenuSeparator({
  className,
  "data-slot": slot = "dropdown-menu-separator",
  render,
  ...props
}: PartProps<ComponentProps<typeof MenuSeparator>>) {
  return <MenuSeparator {...styled(slot, { className, render }, () => menuSeparatorClass)} {...props} />;
}

export function DropdownMenuShortcut(props: ComponentProps<"span">) {
  return <MenuShortcut dataSlot="dropdown-menu-shortcut" {...props} />;
}

export function DropdownMenuSubTrigger({
  className,
  children,
  "data-slot": slot = "dropdown-menu-sub-trigger",
  inset = false,
  render,
  ...props
}: PartProps<ComponentProps<typeof MenuSubTrigger>> & SubTriggerExtraProps) {
  return (
    <MenuSubTrigger
      {...styled(slot, { className, render }, () => menuItemClassName("default", inset))}
      data-inset={inset ? "" : undefined}
      {...props}
    >
      {children}
      <ChevronRight aria-hidden="true" className="ms-auto size-4 text-muted-foreground rtl:-scale-x-100" />
    </MenuSubTrigger>
  );
}
