import { Select as SelectPrimitive } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";
import type { ComponentProps } from "react";
import { cn, controlBorderClass, focusRingClass, menuItemClass, overlaySurfaceClass } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/select#api-reference
// Source: https://base-ui.com/react/components/select#api-reference
export const SelectRoot = SelectPrimitive.Root;

export function SelectGroup({ className, ...props }: ComponentProps<typeof SelectPrimitive.Group>) {
  return <SelectPrimitive.Group className={cn("p-1", className)} data-slot="select-group" {...props} />;
}

export function SelectValue({ className, ...props }: ComponentProps<typeof SelectPrimitive.Value>) {
  return <SelectPrimitive.Value className={cn("truncate", className)} data-slot="select-value" {...props} />;
}

export function SelectLabel({ className, ...props }: ComponentProps<typeof SelectPrimitive.GroupLabel>) {
  return (
    <SelectPrimitive.GroupLabel
      className={cn("px-2.5 py-1.5 text-xs font-medium text-muted-foreground", className)}
      data-slot="select-label"
      {...props}
    />
  );
}

export function SelectSeparator({ className, ...props }: ComponentProps<typeof SelectPrimitive.Separator>) {
  return (
    <SelectPrimitive.Separator
      className={cn("-mx-1 my-1 h-px bg-border", className)}
      data-slot="select-separator"
      {...props}
    />
  );
}

export function SelectTrigger({
  className,
  size = "default",
  children,
  ...props
}: ComponentProps<typeof SelectPrimitive.Trigger> & { size?: "sm" | "default" }) {
  return (
    <SelectPrimitive.Trigger
      className={cn(
        "inline-flex min-w-44 items-center justify-between gap-2 rounded-md px-3 text-sm disabled:cursor-not-allowed disabled:bg-disabled-bg disabled:text-disabled-foreground aria-[invalid=true]:border-destructive aria-[invalid=true]:focus-visible:outline-destructive",
        size === "sm" ? "h-8 text-xs" : "h-9",
        controlBorderClass,
        focusRingClass,
        className,
      )}
      data-size={size}
      data-slot="select-trigger"
      {...props}
    >
      {children}
      <SelectPrimitive.Icon>
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

export function SelectContent({
  className,
  children,
  sideOffset = 6,
  align,
  side,
  ...props
}: ComponentProps<typeof SelectPrimitive.Popup> &
  Pick<ComponentProps<typeof SelectPrimitive.Positioner>, "sideOffset" | "align" | "side">) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Positioner align={align} side={side} sideOffset={sideOffset}>
        <SelectPrimitive.Popup
          className={cn("min-w-44 p-1", overlaySurfaceClass, className)}
          data-slot="select-content"
          {...props}
        >
          <SelectPrimitive.List>{children}</SelectPrimitive.List>
        </SelectPrimitive.Popup>
      </SelectPrimitive.Positioner>
    </SelectPrimitive.Portal>
  );
}

export function SelectItem({ className, children, ...props }: ComponentProps<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item className={cn(menuItemClass, className)} data-slot="select-item" {...props}>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      <SelectPrimitive.ItemIndicator className="ms-auto flex items-center">
        <Check aria-hidden="true" className="size-4 shrink-0 text-foreground" />
      </SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  );
}

export function Select({
  label,
  items,
  value,
  onValueChange,
}: {
  label: string;
  items: readonly { value: string; label: string }[];
  value?: string;
  onValueChange?: (value: string | null) => void;
}) {
  return (
    <SelectRoot
      {...(value === undefined ? {} : { value })}
      {...(onValueChange === undefined ? {} : { onValueChange })}
    >
      <SelectTrigger aria-label={label}>
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </SelectRoot>
  );
}
