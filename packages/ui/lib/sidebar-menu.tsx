import { Separator as SeparatorPrimitive } from "@base-ui/react/separator";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn, controlBorderClass, focusRingClass } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/sidebar#api-reference
export function SidebarGroup({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("relative flex w-full min-w-0 flex-col gap-1 p-2", className)}
      data-slot="sidebar-group"
      {...props}
    />
  );
}

export function SidebarGroupLabel({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex h-7 shrink-0 items-center rounded-md px-2 text-xs font-medium text-muted-foreground",
        className,
      )}
      data-slot="sidebar-group-label"
      {...props}
    />
  );
}

export function SidebarGroupContent({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("w-full text-sm", className)} data-slot="sidebar-group-content" {...props} />;
}

export function SidebarMenu({ className, ...props }: ComponentProps<"ul">) {
  return (
    <ul className={cn("flex w-full min-w-0 flex-col gap-1", className)} data-slot="sidebar-menu" {...props} />
  );
}

export function SidebarMenuItem({ className, ...props }: ComponentProps<"li">) {
  return <li className={cn("group/menu-item relative", className)} data-slot="sidebar-menu-item" {...props} />;
}

const sidebarMenuButtonVariants = cva(
  cn(
    "peer/menu-button flex w-full items-center gap-2 overflow-hidden rounded-md p-2 text-start text-sm text-surface-foreground transition-colors",
    "hover:bg-accent hover:text-accent-foreground",
    "data-[active=true]:bg-accent data-[active=true]:font-medium data-[active=true]:text-accent-foreground",
    "disabled:pointer-events-none disabled:bg-disabled-bg disabled:text-disabled-foreground",
    "data-[disabled]:pointer-events-none data-[disabled]:bg-disabled-bg data-[disabled]:text-disabled-foreground",
    "[&>svg]:size-4 [&>svg]:shrink-0",
    focusRingClass,
  ),
  {
    variants: {
      variant: {
        default: "",
        outline: "border border-border bg-background hover:bg-accent",
      },
      size: {
        sm: "h-7 text-xs",
        default: "h-8 text-sm",
        lg: "h-12 text-sm",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export function SidebarMenuButton({
  className,
  isActive = false,
  variant = "default",
  size = "default",
  type = "button",
  ...props
}: ComponentProps<"button"> & VariantProps<typeof sidebarMenuButtonVariants> & { isActive?: boolean }) {
  return (
    <button
      className={cn(sidebarMenuButtonVariants({ variant, size }), className)}
      data-active={isActive ? "true" : undefined}
      data-size={size ?? "default"}
      data-slot="sidebar-menu-button"
      type={type}
      {...props}
    />
  );
}

export function SidebarMenuBadge({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      className={cn(
        "pointer-events-none absolute end-2 top-1/2 flex h-5 min-w-5 -translate-y-1/2 items-center justify-center rounded-sm px-1 text-xs font-medium tabular-nums text-muted-foreground select-none",
        className,
      )}
      data-slot="sidebar-menu-badge"
      {...props}
    />
  );
}

export function SidebarHeader({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("flex flex-col gap-2 p-3", className)} data-slot="sidebar-header" {...props} />;
}

export function SidebarFooter({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("flex flex-col gap-2 p-3", className)} data-slot="sidebar-footer" {...props} />;
}

export function SidebarContent({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("flex min-h-0 flex-1 flex-col gap-2 overflow-auto p-2", className)}
      data-slot="sidebar-content"
      {...props}
    />
  );
}

export function SidebarSeparator({ className, ...props }: ComponentProps<typeof SeparatorPrimitive>) {
  return (
    <SeparatorPrimitive
      className={cn("mx-2 h-px w-auto bg-border", className)}
      data-slot="sidebar-separator"
      {...props}
    />
  );
}

export function SidebarInput({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "h-8 w-full rounded-md px-2.5 text-sm placeholder:text-muted-foreground",
        controlBorderClass,
        focusRingClass,
        className,
      )}
      data-slot="sidebar-input"
      {...props}
    />
  );
}
