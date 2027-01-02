import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { cva } from "class-variance-authority";
import { Check, Circle, X } from "lucide-react";
import type { ComponentProps, KeyboardEvent } from "react";
import { useUiLabels } from "./ui-kit.tsx";
import { cn, focusRingClass, menuItemClass } from "./utils.ts";

export const modalCloseButtonClass = cn(
  "absolute top-4 end-4 inline-flex size-7 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
  focusRingClass,
);

const modalHeaderClass = "flex flex-col gap-1.5 text-center sm:text-start";
const modalFooterClass = "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end";
export const modalTitleClass = "text-lg font-semibold leading-none tracking-tight text-foreground";
export const modalDescriptionClass = "text-sm text-muted-foreground";

export function CloseIcon() {
  const labels = useUiLabels();
  return (
    <>
      <X aria-hidden="true" className="size-4" />
      <span className="sr-only">{labels.close}</span>
    </>
  );
}

/** For a UI SDK popup, because a Base UI dialog around it would close on the same Escape. */
export function keepEscapeInside(
  event: KeyboardEvent<HTMLDivElement>,
  onKeyDown?: ComponentProps<"div">["onKeyDown"],
) {
  onKeyDown?.(event);
  const inside = event.target instanceof Node && event.currentTarget.contains(event.target);
  if (event.key === "Escape" && inside) {
    event.stopPropagation();
    event.nativeEvent.stopPropagation();
  }
}

export type PopupPlacementProps = {
  side?: "top" | "right" | "bottom" | "left" | "inline-start" | "inline-end" | undefined;
  align?: "start" | "center" | "end" | undefined;
  sideOffset?: number | undefined;
};

const menuItemVariants = cva(menuItemClass, {
  variants: {
    variant: {
      default: "",
      destructive:
        "text-destructive data-[highlighted]:bg-destructive-soft-bg data-[highlighted]:text-destructive-soft-fg",
    },
    inset: {
      true: "ps-8",
      false: "",
    },
  },
  defaultVariants: {
    variant: "default",
    inset: false,
  },
});

export const menuContentClass = "min-w-44 p-1";
export const menuLabelClass = "px-2.5 py-1.5 text-xs font-medium text-muted-foreground";
export const menuSeparatorClass = "-mx-1 my-1 h-px bg-border";
const menuShortcutClass = "ms-auto text-xs tracking-widest text-muted-foreground";
export const menuChoiceItemClass =
  "relative flex cursor-default select-none items-center gap-2 rounded-sm py-1.5 ps-8 pe-2.5 text-sm outline-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:bg-disabled-bg data-[disabled]:text-disabled-foreground pointer-coarse:min-h-11";
export const menuIndicatorClass = "absolute start-2.5 flex size-3.5 items-center justify-center";

export type MenuItemExtraProps = { variant?: "default" | "destructive"; inset?: boolean };
export type SubTriggerExtraProps = { inset?: boolean };

type ClassNameProp<S> = string | ((state: S) => string | undefined) | undefined;

function mergeMenuClass<S>(base: string, className: ClassNameProp<S>): ClassNameProp<S> {
  return typeof className === "function" ? (state: S) => cn(base, className(state)) : cn(base, className);
}

export function menuItemClassName<S = never>(
  variant: "default" | "destructive",
  inset: boolean,
  className?: ClassNameProp<S>,
) {
  return mergeMenuClass(menuItemVariants({ variant, inset }), className);
}

export function MenuShortcut({ dataSlot, className, ...props }: ComponentProps<"span"> & { dataSlot: string }) {
  return <span className={cn(menuShortcutClass, className)} data-slot={dataSlot} {...props} />;
}

export function OverlayHeader({ className, dataSlot, ...props }: ComponentProps<"div"> & { dataSlot: string }) {
  return <div className={cn(modalHeaderClass, className)} data-slot={dataSlot} {...props} />;
}

export function OverlayFooter({ className, dataSlot, ...props }: ComponentProps<"div"> & { dataSlot: string }) {
  return <div className={cn(modalFooterClass, className)} data-slot={dataSlot} {...props} />;
}

export function SharedMenuItem({
  dataSlot,
  className,
  variant = "default",
  inset = false,
  ...props
}: ComponentProps<typeof MenuPrimitive.Item> & MenuItemExtraProps & { dataSlot: string }) {
  return (
    <MenuPrimitive.Item
      className={menuItemClassName(variant, inset, className)}
      data-inset={inset ? "" : undefined}
      data-slot={dataSlot}
      data-variant={variant}
      {...props}
    />
  );
}

export function SharedMenuCheckboxItem({
  dataSlot,
  className,
  children,
  ...props
}: ComponentProps<typeof MenuPrimitive.CheckboxItem> & { dataSlot: string }) {
  return (
    <MenuPrimitive.CheckboxItem className={cn(menuChoiceItemClass, className)} data-slot={dataSlot} {...props}>
      <MenuPrimitive.CheckboxItemIndicator className={menuIndicatorClass}>
        <Check aria-hidden="true" className="size-3.5" />
      </MenuPrimitive.CheckboxItemIndicator>
      {children}
    </MenuPrimitive.CheckboxItem>
  );
}

export function SharedMenuRadioItem({
  dataSlot,
  className,
  children,
  ...props
}: ComponentProps<typeof MenuPrimitive.RadioItem> & { dataSlot: string }) {
  return (
    <MenuPrimitive.RadioItem className={cn(menuChoiceItemClass, className)} data-slot={dataSlot} {...props}>
      <MenuPrimitive.RadioItemIndicator className={menuIndicatorClass}>
        <Circle aria-hidden="true" className="size-2 fill-current" />
      </MenuPrimitive.RadioItemIndicator>
      {children}
    </MenuPrimitive.RadioItem>
  );
}
