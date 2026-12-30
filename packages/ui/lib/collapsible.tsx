import {
  Collapsible as CollapsiblePrimitive,
  CollapsiblePanel as CollapsiblePanelPrimitive,
  CollapsibleTrigger as CollapsibleTriggerPrimitive,
} from "@ui-sdk/react/collapsible";
import type { ComponentProps } from "react";
import { cn, focusRingClass } from "./utils.ts";

// Source: https://ui-sdk.dev/docs/react/components/collapsible#api-reference
export function Collapsible({ className, ...props }: ComponentProps<typeof CollapsiblePrimitive>) {
  return <CollapsiblePrimitive className={cn("w-full", className)} data-slot="collapsible" {...props} />;
}

export function CollapsibleTrigger({ className, ...props }: ComponentProps<typeof CollapsibleTriggerPrimitive>) {
  return (
    <CollapsibleTriggerPrimitive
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

export function CollapsiblePanel({ className, ...props }: ComponentProps<typeof CollapsiblePanelPrimitive>) {
  return (
    <CollapsiblePanelPrimitive
      className={cn(
        "h-(--collapsible-panel-height) overflow-hidden text-sm text-muted-foreground transition-[height,opacity] duration-(--motion-base)",
        "data-[ending-style]:h-0 data-[ending-style]:opacity-0 data-[starting-style]:h-0 data-[starting-style]:opacity-0",
        className,
      )}
      data-slot="collapsible-panel"
      {...props}
    />
  );
}
