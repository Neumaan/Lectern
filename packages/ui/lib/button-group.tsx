import { Separator } from "@base-ui/react/separator";
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/button-group#api-reference
// An open menu is drawn beside its trigger as a `[popover]`, so it is a child here but not one of the joined buttons.
export const buttonGroupVariants = cva(
  "flex w-fit items-stretch has-[>[data-slot=button-group]]:gap-2 [&>*:not([popover])]:focus-visible:relative [&>*:not([popover])]:focus-visible:z-10",
  {
    variants: {
      orientation: {
        horizontal:
          "[&>*:not([popover],:first-child)]:rounded-s-none [&>*:not([popover],:first-child)]:border-s-0 [&>*:not([popover]):has(~:not([popover]))]:rounded-e-none",
        vertical:
          "flex-col [&>*:not([popover],:first-child)]:rounded-t-none [&>*:not([popover],:first-child)]:border-t-0 [&>*:not([popover]):has(~:not([popover]))]:rounded-b-none",
      },
    },
    defaultVariants: {
      orientation: "horizontal",
    },
  },
);

export type ButtonGroupProps = useRender.ComponentProps<"div"> & VariantProps<typeof buttonGroupVariants>;

export function ButtonGroup({ className, orientation = "horizontal", render, ...props }: ButtonGroupProps) {
  return useRender({
    defaultTagName: "div",
    render,
    props: mergeProps<"div">(
      { role: "group", className: cn(buttonGroupVariants({ orientation }), className) },
      props,
    ),
    state: { slot: "button-group", orientation },
  });
}

export function ButtonGroupText({ className, render, ...props }: useRender.ComponentProps<"div">) {
  return useRender({
    defaultTagName: "div",
    render,
    props: mergeProps<"div">(
      {
        className: cn(
          "flex items-center gap-2 rounded-md border border-border bg-muted px-3 text-sm font-medium text-foreground",
          className,
        ),
      },
      props,
    ),
    state: { slot: "button-group-text" },
  });
}

export function ButtonGroupSeparator({
  className,
  orientation = "vertical",
  ...props
}: ComponentProps<typeof Separator>) {
  return (
    <Separator
      className={cn(
        "relative m-0 self-stretch bg-border data-[orientation=horizontal]:h-px data-[orientation=vertical]:w-px",
        className,
      )}
      data-slot="button-group-separator"
      orientation={orientation}
      {...props}
    />
  );
}
