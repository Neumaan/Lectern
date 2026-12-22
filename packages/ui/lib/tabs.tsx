import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn, focusRingClass } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/tabs#api-reference
// Source: https://base-ui.com/react/components/tabs#api-reference
export function Tabs({ className, ...props }: ComponentProps<typeof TabsPrimitive.Root>) {
  return (
    <TabsPrimitive.Root
      className={cn("flex flex-col gap-2 data-[orientation=vertical]:flex-row", className)}
      data-slot="tabs"
      {...props}
    />
  );
}

export const tabsListVariants = cva(
  "group/tabs-list inline-flex w-fit items-center justify-center text-muted-foreground data-[orientation=vertical]:h-fit data-[orientation=vertical]:flex-col data-[orientation=vertical]:items-stretch",
  {
    variants: {
      variant: {
        default: "gap-1 rounded-md bg-muted p-1",
        line: "gap-1 rounded-none border-b border-border bg-transparent p-0 data-[orientation=vertical]:border-e data-[orientation=vertical]:border-b-0",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export function TabsList({
  className,
  variant = "default",
  ...props
}: ComponentProps<typeof TabsPrimitive.List> & VariantProps<typeof tabsListVariants>) {
  return (
    <TabsPrimitive.List
      className={cn(tabsListVariants({ variant }), className)}
      data-slot="tabs-list"
      data-variant={variant ?? "default"}
      {...props}
    />
  );
}

export function TabsTrigger({ className, ...props }: ComponentProps<typeof TabsPrimitive.Tab>) {
  return (
    <TabsPrimitive.Tab
      className={cn(
        "relative inline-flex items-center justify-center gap-1.5 rounded-sm px-3 py-1.5 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors select-none",
        "hover:text-foreground",
        "data-[orientation=vertical]:justify-start",
        "data-[active]:bg-surface-elevated data-[active]:text-foreground data-[active]:shadow-xs",
        "group-data-[variant=line]/tabs-list:rounded-none group-data-[variant=line]/tabs-list:border-transparent group-data-[variant=line]/tabs-list:bg-transparent group-data-[variant=line]/tabs-list:shadow-none",
        "group-data-[variant=line]/tabs-list:data-[orientation=horizontal]:border-b-2 group-data-[variant=line]/tabs-list:data-[orientation=vertical]:border-e-2",
        "group-data-[variant=line]/tabs-list:data-[active]:border-primary group-data-[variant=line]/tabs-list:data-[active]:bg-transparent group-data-[variant=line]/tabs-list:data-[active]:shadow-none",
        "disabled:pointer-events-none disabled:bg-disabled-bg disabled:text-disabled-foreground",
        "data-[disabled]:pointer-events-none data-[disabled]:bg-disabled-bg data-[disabled]:text-disabled-foreground",
        focusRingClass,
        className,
      )}
      data-slot="tabs-trigger"
      {...props}
    />
  );
}

export function TabsContent({ className, ...props }: ComponentProps<typeof TabsPrimitive.Panel>) {
  return (
    <TabsPrimitive.Panel
      className={cn(
        "mt-3 flex-1 text-sm text-foreground data-[orientation=vertical]:mt-0",
        focusRingClass,
        className,
      )}
      data-slot="tabs-content"
      {...props}
    />
  );
}
