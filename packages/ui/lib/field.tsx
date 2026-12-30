import { Field as FieldPrimitive } from "@base-ui/react/field";
import { Fieldset as FieldsetPrimitive } from "@base-ui/react/fieldset";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/field#api-reference
// Source: https://base-ui.com/react/components/field#api-reference
const fieldVariants = cva(
  "group/field flex w-full gap-2 data-[disabled]:cursor-not-allowed data-[invalid]:text-destructive",
  {
    variants: {
      orientation: {
        vertical: "flex-col [&>*:not([popover])]:w-full",
        horizontal: "flex-row items-center has-[>[data-slot=field-content]]:items-start",
        responsive:
          "flex-col [&>*:not([popover])]:w-full sm:flex-row sm:items-center sm:[&>*:not([popover])]:w-auto",
      },
    },
    defaultVariants: {
      orientation: "vertical",
    },
  },
);

export function Field({
  className,
  orientation = "vertical",
  ...props
}: ComponentProps<typeof FieldPrimitive.Root> & VariantProps<typeof fieldVariants>) {
  return (
    <FieldPrimitive.Root
      className={cn(fieldVariants({ orientation }), className)}
      data-orientation={orientation}
      data-slot="field"
      {...props}
    />
  );
}

export function FieldSet({ className, ...props }: ComponentProps<typeof FieldsetPrimitive.Root>) {
  return (
    <FieldsetPrimitive.Root
      className={cn("m-0 flex min-w-0 flex-col gap-4 border-0 p-0", className)}
      data-slot="field-set"
      {...props}
    />
  );
}

export function FieldLegend({
  className,
  variant = "legend",
  ...props
}: ComponentProps<typeof FieldsetPrimitive.Legend> & { variant?: "legend" | "label" }) {
  return (
    <FieldsetPrimitive.Legend
      className={cn(
        "font-medium text-foreground data-[variant=label]:text-sm data-[variant=legend]:text-base",
        className,
      )}
      data-slot="field-legend"
      data-variant={variant}
      {...props}
    />
  );
}

export function FieldGroup({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("group/field-group flex w-full flex-col gap-5", className)}
      data-slot="field-group"
      {...props}
    />
  );
}

export function FieldContent({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("group/field-content flex flex-1 flex-col gap-1 leading-snug", className)}
      data-slot="field-content"
      {...props}
    />
  );
}

export function FieldLabel({ className, ...props }: ComponentProps<typeof FieldPrimitive.Label>) {
  return (
    <FieldPrimitive.Label
      className={cn(
        "flex w-fit items-center gap-2 text-sm font-medium leading-tight text-foreground select-none data-[disabled]:cursor-not-allowed data-[disabled]:text-disabled-foreground data-[invalid]:text-destructive",
        className,
      )}
      data-slot="field-label"
      {...props}
    />
  );
}

export function FieldTitle({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex w-fit items-center gap-2 text-sm font-medium leading-snug text-foreground group-data-[disabled]/field:text-disabled-foreground",
        className,
      )}
      data-slot="field-title"
      {...props}
    />
  );
}

export function FieldDescription({ className, ...props }: ComponentProps<typeof FieldPrimitive.Description>) {
  return (
    <FieldPrimitive.Description
      className={cn("text-sm font-normal leading-normal text-muted-foreground", className)}
      data-slot="field-description"
      {...props}
    />
  );
}

export function FieldSeparator({ className, children, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("relative flex items-center gap-3 text-sm text-muted-foreground", className)}
      data-slot="field-separator"
      {...props}
    >
      <div aria-hidden="true" className="h-px flex-1 bg-border" />
      {children !== undefined && <span className="shrink-0 bg-background px-1">{children}</span>}
      {children !== undefined && <div aria-hidden="true" className="h-px flex-1 bg-border" />}
    </div>
  );
}

export function FieldError({ className, ...props }: ComponentProps<typeof FieldPrimitive.Error>) {
  return (
    <FieldPrimitive.Error
      className={cn("text-sm font-normal leading-normal text-destructive", className)}
      data-slot="field-error"
      {...props}
    />
  );
}
