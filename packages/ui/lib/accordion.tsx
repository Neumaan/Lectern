import { Accordion as AccordionPrimitive } from "@base-ui/react/accordion";
import { ChevronDown } from "lucide-react";
import type { ComponentProps } from "react";
import { cn, focusRingClass } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/accordion#api-reference
// Source: https://base-ui.com/react/components/accordion#api-reference
export function Accordion({ className, ...props }: ComponentProps<typeof AccordionPrimitive.Root>) {
  return <AccordionPrimitive.Root className={cn("w-full", className)} data-slot="accordion" {...props} />;
}

export function AccordionItem({ className, ...props }: ComponentProps<typeof AccordionPrimitive.Item>) {
  return (
    <AccordionPrimitive.Item
      className={cn("border-b border-border last:border-b-0", className)}
      data-slot="accordion-item"
      {...props}
    />
  );
}

export function AccordionHeader({ className, ...props }: ComponentProps<typeof AccordionPrimitive.Header>) {
  return <AccordionPrimitive.Header className={cn("flex", className)} data-slot="accordion-header" {...props} />;
}

export function AccordionTrigger({
  className,
  children,
  ...props
}: ComponentProps<typeof AccordionPrimitive.Trigger>) {
  return (
    <AccordionPrimitive.Trigger
      className={cn(
        "flex w-full flex-1 items-center justify-between gap-2 rounded-sm py-3 text-start text-sm font-medium text-foreground transition-colors hover:underline",
        "disabled:pointer-events-none disabled:text-disabled-foreground data-[disabled]:pointer-events-none data-[disabled]:text-disabled-foreground",
        "[&[data-panel-open]>svg]:rotate-180",
        focusRingClass,
        className,
      )}
      data-slot="accordion-trigger"
      {...props}
    >
      {children}
      <ChevronDown
        aria-hidden="true"
        className="size-4 shrink-0 text-muted-foreground transition-transform duration-(--motion-base)"
      />
    </AccordionPrimitive.Trigger>
  );
}

export function AccordionPanel({
  className,
  children,
  ...props
}: ComponentProps<typeof AccordionPrimitive.Panel>) {
  return (
    <AccordionPrimitive.Panel
      className={cn(
        "h-(--accordion-panel-height) overflow-hidden text-sm text-muted-foreground transition-[height,opacity] duration-(--motion-base)",
        "data-[ending-style]:h-0 data-[ending-style]:opacity-0 data-[starting-style]:h-0 data-[starting-style]:opacity-0",
        "[&[hidden]:not([hidden='until-found'])]:hidden",
        className,
      )}
      data-slot="accordion-panel"
      {...props}
    >
      <div className="pb-3">{children}</div>
    </AccordionPrimitive.Panel>
  );
}
