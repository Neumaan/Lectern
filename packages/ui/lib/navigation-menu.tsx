import { NavigationMenu as NavigationMenuPrimitive } from "@base-ui/react/navigation-menu";
import { cva } from "class-variance-authority";
import { ChevronDown } from "lucide-react";
import type { ComponentProps } from "react";
import type { PopupPlacementProps } from "./overlay-shared.tsx";
import { layeredPortal } from "./popup-layer.tsx";
import { cn, focusRingClass, overlaySurfaceClass } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/navigation-menu#api-reference
// Source: https://base-ui.com/react/components/navigation-menu#api-reference
export const navigationMenuTriggerStyle = cva(
  cn(
    "inline-flex h-9 w-max items-center justify-center rounded-md bg-background px-4 py-2 text-sm font-medium whitespace-nowrap text-foreground transition-colors",
    "hover:bg-accent hover:text-accent-foreground",
    "data-[popup-open]:bg-accent data-[popup-open]:text-accent-foreground",
    "disabled:pointer-events-none disabled:bg-disabled-bg disabled:text-disabled-foreground",
    "data-[disabled]:pointer-events-none data-[disabled]:bg-disabled-bg data-[disabled]:text-disabled-foreground",
    focusRingClass,
  ),
);

export function NavigationMenu({ className, ...props }: ComponentProps<typeof NavigationMenuPrimitive.Root>) {
  return (
    <NavigationMenuPrimitive.Root
      className={cn("relative flex max-w-max flex-1 items-center justify-center", className)}
      data-slot="navigation-menu"
      {...props}
    />
  );
}

export function NavigationMenuList({ className, ...props }: ComponentProps<typeof NavigationMenuPrimitive.List>) {
  return (
    <NavigationMenuPrimitive.List
      className={cn("flex flex-1 list-none items-center justify-center gap-1", className)}
      data-slot="navigation-menu-list"
      {...props}
    />
  );
}

export function NavigationMenuItem({ className, ...props }: ComponentProps<typeof NavigationMenuPrimitive.Item>) {
  return (
    <NavigationMenuPrimitive.Item
      className={cn("relative", className)}
      data-slot="navigation-menu-item"
      {...props}
    />
  );
}

export function NavigationMenuTrigger({
  className,
  children,
  ...props
}: ComponentProps<typeof NavigationMenuPrimitive.Trigger>) {
  return (
    <NavigationMenuPrimitive.Trigger
      className={cn(navigationMenuTriggerStyle(), "group gap-1", className)}
      data-slot="navigation-menu-trigger"
      {...props}
    >
      {children}
      <NavigationMenuPrimitive.Icon className="inline-flex transition-transform duration-(--motion-fast) group-data-[popup-open]:rotate-180">
        <ChevronDown aria-hidden="true" className="size-3.5" />
      </NavigationMenuPrimitive.Icon>
    </NavigationMenuPrimitive.Trigger>
  );
}

export function NavigationMenuContent({
  className,
  ...props
}: ComponentProps<typeof NavigationMenuPrimitive.Content>) {
  return (
    <NavigationMenuPrimitive.Content
      className={cn(
        "p-2 text-sm text-popover-foreground transition-[opacity,transform] duration-(--motion-base)",
        "data-[ending-style]:opacity-0 data-[starting-style]:opacity-0",
        className,
      )}
      data-slot="navigation-menu-content"
      {...props}
    />
  );
}

export function NavigationMenuLink({ className, ...props }: ComponentProps<typeof NavigationMenuPrimitive.Link>) {
  return (
    <NavigationMenuPrimitive.Link
      className={cn(
        "flex flex-col gap-1 rounded-sm px-3 py-2 text-sm text-foreground transition-colors",
        "hover:bg-accent hover:text-accent-foreground",
        "data-[active]:bg-accent data-[active]:text-accent-foreground",
        focusRingClass,
        className,
      )}
      data-slot="navigation-menu-link"
      {...props}
    />
  );
}

export function NavigationMenuIndicator({
  className,
  ...props
}: ComponentProps<typeof NavigationMenuPrimitive.Arrow>) {
  return (
    <NavigationMenuPrimitive.Arrow
      className={cn(
        "z-10 flex size-2.5 rotate-45 border-s border-t border-border bg-popover",
        "data-[side=bottom]:-top-1.5 data-[side=top]:-bottom-1.5 data-[side=top]:rotate-225",
        className,
      )}
      data-slot="navigation-menu-indicator"
      {...props}
    />
  );
}

const NavigationMenuPortal = layeredPortal(NavigationMenuPrimitive.Portal);

export function NavigationMenuViewport({
  className,
  align = "start",
  side = "bottom",
  sideOffset = 8,
  ...props
}: ComponentProps<typeof NavigationMenuPrimitive.Viewport> & PopupPlacementProps) {
  return (
    <NavigationMenuPortal>
      <NavigationMenuPrimitive.Positioner align={align} side={side} sideOffset={sideOffset}>
        <NavigationMenuPrimitive.Popup
          className={cn(
            "h-[var(--popup-height)] w-[var(--popup-width)] origin-[var(--transform-origin)] transition-[width,height,transform,opacity] duration-(--motion-base)",
            "data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0",
            overlaySurfaceClass,
          )}
          data-slot="navigation-menu-popup"
        >
          <NavigationMenuIndicator />
          <NavigationMenuPrimitive.Viewport
            className={cn("relative h-full w-full overflow-hidden", className)}
            data-slot="navigation-menu-viewport"
            {...props}
          />
        </NavigationMenuPrimitive.Popup>
      </NavigationMenuPrimitive.Positioner>
    </NavigationMenuPortal>
  );
}
