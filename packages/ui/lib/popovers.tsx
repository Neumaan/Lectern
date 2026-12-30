import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { PreviewCard as PreviewCardPrimitive } from "@base-ui/react/preview-card";
import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";
import type { ComponentProps } from "react";
import { modalDescriptionClass, type PopupPlacementProps } from "./overlay-shared.tsx";
import { layeredPortal } from "./popup-layer.tsx";
import { cn, overlaySurfaceClass } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/popover#api-reference
// Source: https://ui.shadcn.com/docs/components/base/hover-card#api-reference
// Source: https://ui.shadcn.com/docs/components/base/tooltip#api-reference
export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverClose = PopoverPrimitive.Close;

export function PopoverAnchor({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("inline-flex", className)} data-slot="popover-anchor" {...props} />;
}

export function PopoverHeader({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("flex flex-col gap-1 text-sm", className)} data-slot="popover-header" {...props} />;
}

export function PopoverTitle({ className, ...props }: ComponentProps<typeof PopoverPrimitive.Title>) {
  return (
    <PopoverPrimitive.Title
      className={cn("font-medium leading-none text-foreground", className)}
      data-slot="popover-title"
      {...props}
    />
  );
}

export function PopoverDescription({ className, ...props }: ComponentProps<typeof PopoverPrimitive.Description>) {
  return (
    <PopoverPrimitive.Description
      className={cn(modalDescriptionClass, className)}
      data-slot="popover-description"
      {...props}
    />
  );
}

const PopoverPortal = layeredPortal(PopoverPrimitive.Portal);

export function PopoverContent({
  className,
  children,
  side,
  align,
  sideOffset = 6,
  ...props
}: ComponentProps<typeof PopoverPrimitive.Popup> & PopupPlacementProps) {
  return (
    <PopoverPortal>
      <PopoverPrimitive.Positioner align={align} side={side} sideOffset={sideOffset}>
        <PopoverPrimitive.Popup
          className={cn("w-72 p-4", overlaySurfaceClass, className)}
          data-slot="popover-content"
          {...props}
        >
          {children}
        </PopoverPrimitive.Popup>
      </PopoverPrimitive.Positioner>
    </PopoverPortal>
  );
}

export const HoverCard = PreviewCardPrimitive.Root;
export const HoverCardTrigger = PreviewCardPrimitive.Trigger;

const HoverCardPortal = layeredPortal(PreviewCardPrimitive.Portal);

export function HoverCardContent({
  className,
  children,
  side,
  align,
  sideOffset = 6,
  ...props
}: ComponentProps<typeof PreviewCardPrimitive.Popup> & PopupPlacementProps) {
  return (
    <HoverCardPortal>
      <PreviewCardPrimitive.Positioner align={align} side={side} sideOffset={sideOffset}>
        <PreviewCardPrimitive.Popup
          className={cn("w-64 p-3", overlaySurfaceClass, className)}
          data-slot="hover-card-content"
          {...props}
        >
          {children}
        </PreviewCardPrimitive.Popup>
      </PreviewCardPrimitive.Positioner>
    </HoverCardPortal>
  );
}

export const TooltipProvider = TooltipPrimitive.Provider;
export const Tooltip = TooltipPrimitive.Root;
export const TooltipTrigger = TooltipPrimitive.Trigger;

const TooltipPortal = layeredPortal(TooltipPrimitive.Portal);

export function TooltipContent({
  className,
  children,
  side,
  align,
  sideOffset = 6,
  ...props
}: ComponentProps<typeof TooltipPrimitive.Popup> & PopupPlacementProps) {
  return (
    <TooltipPortal>
      <TooltipPrimitive.Positioner align={align} side={side} sideOffset={sideOffset}>
        <TooltipPrimitive.Popup
          className={cn("rounded-sm bg-primary px-2.5 py-1 text-xs text-primary-foreground shadow-sm", className)}
          data-slot="tooltip-content"
          {...props}
        >
          {children}
          <TooltipPrimitive.Arrow
            aria-hidden="true"
            className="size-2 rotate-45 bg-primary data-[side=bottom]:-top-1 data-[side=left]:-right-1 data-[side=right]:-left-1 data-[side=top]:-bottom-1"
            data-slot="tooltip-arrow"
          />
        </TooltipPrimitive.Popup>
      </TooltipPrimitive.Positioner>
    </TooltipPortal>
  );
}
