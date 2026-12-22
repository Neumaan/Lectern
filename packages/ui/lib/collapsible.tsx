import { Collapsible as CollapsiblePrimitive } from "@base-ui/react/collapsible";
import type { ComponentProps } from "react";
import { cn, focusRingClass } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/collapsible#api-reference
// Source: https://base-ui.com/react/components/collapsible#api-reference
export function Collapsible({ className, ...props }: ComponentProps<typeof CollapsiblePrimitive.Root>) {
  return <CollapsiblePrimitive.Root className={cn("w-full", className)} data-slot="collapsible" {...props} />;
}

export function CollapsibleTrigger({ className, ...props }: ComponentProps<typeof CollapsiblePrimitive.Trigger>) {
  return (
    <CollapsiblePrimitive.Trigger
      className={cn(
        "inline-flex items-center gap-2 rounded-sm text-sm font-medium text-foreground transition-colors",
        "disabled:pointer-events-none disabled:text-disabled-foreground data-[disabled]:pointer-events-none data-[disabled]:text-disabled-foreground",
        focusRingClass,
        className,
      )}
      data-slot="collapsible-trigger"
      {...props}
    />
  );
}

export function CollapsiblePanel({ className, ...props }: ComponentProps<typeof CollapsiblePrimitive.Panel>) {
  return (
    <CollapsiblePrimitive.Panel
      className={cn(
        "overflow-hidden text-sm text-muted-foreground transition-[height,opacity] duration-(--motion-base)",
        "data-[ending-style]:h-0 data-[ending-style]:opacity-0 data-[starting-style]:h-0 data-[starting-style]:opacity-0",
        className,
      )}
      data-slot="collapsible-panel"
      {...props}
    />
  );
}
