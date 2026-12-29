import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { Check } from "lucide-react";
import type { ComponentProps } from "react";
import { layeredPortal } from "./popup-layer.tsx";
import { useUiLabels } from "./ui-kit.tsx";
import { cn, controlBorderClass, focusRingClass, menuItemClass, overlaySurfaceClass } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/combobox#api-reference
// Source: https://base-ui.com/react/components/combobox#api-reference
export const ComboboxRoot = ComboboxPrimitive.Root;

export function ComboboxInput({ className, ...props }: ComponentProps<typeof ComboboxPrimitive.Input>) {
  return (
    <ComboboxPrimitive.Input
      className={cn(
        "h-9 w-full rounded-md px-3 text-sm placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:bg-disabled-bg disabled:text-disabled-foreground aria-[invalid=true]:border-destructive aria-[invalid=true]:focus-visible:outline-destructive",
        controlBorderClass,
        focusRingClass,
        className,
      )}
      data-slot="combobox-input"
      {...props}
    />
  );
}

const ComboboxPortal = layeredPortal(ComboboxPrimitive.Portal);

export function ComboboxContent({
  className,
  children,
  sideOffset = 6,
  align,
  side,
  ...props
}: ComponentProps<typeof ComboboxPrimitive.Popup> &
  Pick<ComponentProps<typeof ComboboxPrimitive.Positioner>, "sideOffset" | "align" | "side">) {
  return (
    <ComboboxPortal>
      <ComboboxPrimitive.Positioner align={align} side={side} sideOffset={sideOffset}>
        <ComboboxPrimitive.Popup
          className={cn("w-56 p-1", overlaySurfaceClass, className)}
          data-slot="combobox-content"
          {...props}
        >
          {children}
        </ComboboxPrimitive.Popup>
      </ComboboxPrimitive.Positioner>
    </ComboboxPortal>
  );
}

export function ComboboxList({ className, ...props }: ComponentProps<typeof ComboboxPrimitive.List>) {
  return <ComboboxPrimitive.List className={cn("outline-none", className)} data-slot="combobox-list" {...props} />;
}

export function ComboboxItem({ className, children, ...props }: ComponentProps<typeof ComboboxPrimitive.Item>) {
  return (
    <ComboboxPrimitive.Item className={cn(menuItemClass, className)} data-slot="combobox-item" {...props}>
      {children}
      <ComboboxPrimitive.ItemIndicator className="ms-auto flex items-center">
        <Check aria-hidden="true" className="size-4 shrink-0 text-foreground" />
      </ComboboxPrimitive.ItemIndicator>
    </ComboboxPrimitive.Item>
  );
}

export function ComboboxEmpty({ className, ...props }: ComponentProps<typeof ComboboxPrimitive.Empty>) {
  return (
    <ComboboxPrimitive.Empty
      className={cn("px-2.5 py-2 text-sm text-muted-foreground", className)}
      data-slot="combobox-empty"
      {...props}
    />
  );
}

export function ComboboxGroup({ className, ...props }: ComponentProps<typeof ComboboxPrimitive.Group>) {
  return <ComboboxPrimitive.Group className={cn("p-1", className)} data-slot="combobox-group" {...props} />;
}

export function Combobox({
  label,
  items,
  placeholder,
}: {
  label: string;
  items: readonly string[];
  placeholder?: string;
}) {
  const labels = useUiLabels();
  return (
    <ComboboxRoot items={[...items]}>
      <ComboboxInput aria-label={label} placeholder={placeholder ?? label} />
      <ComboboxContent>
        <ComboboxEmpty>{labels.noMatches}</ComboboxEmpty>
        <ComboboxList>
          {(item: string) => (
            <ComboboxItem key={item} value={item}>
              {item}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </ComboboxRoot>
  );
}
