import { Field as FieldPrimitive } from "@base-ui/react/field";
import { itemKey } from "@ui-sdk/core/renderer";
import { select } from "@ui-sdk/core/select";
import { mergeProps, PartAttributesProvider } from "@ui-sdk/react/primitive";
import * as SelectPrimitive from "@ui-sdk/react/select";
import { Check, ChevronDown } from "lucide-react";
import { useState, type ComponentProps, type ElementType, type FocusEvent, type ReactNode } from "react";
import { menuLabelClass, menuSeparatorClass } from "./overlay-shared.tsx";
import { PhoneSheetBody, phoneSheetClass, phoneSheetRowClass, useInPhoneSheet } from "./phone-sheet.tsx";
import { cn, controlBorderClass, focusRingClass, menuItemClass, overlaySurfaceClass } from "./utils.ts";

/** Wires the trigger and the hidden form input to Base UI's `Field`. The trigger's own props win. */
function fieldPartProps(field: ComponentProps<"input">, slot: string, own: Record<string, unknown>) {
  const { disabled: _disabled, name: _name, onBlur, onChange: _onChange, ref, ...shared } = field;
  if (slot === "form-input") return { ...own, ref };
  if (slot !== "trigger") return own;
  const leaveField = (event: FocusEvent<HTMLInputElement>) => {
    const list = document.getElementById(event.currentTarget.getAttribute("aria-controls") ?? "");
    // Focus that moves into the open list is still in the field.
    if (!list?.contains(event.relatedTarget)) onBlur?.(event);
  };
  const describedBy = [own["aria-describedby"], field["aria-describedby"]].filter(Boolean).join(" ");
  return mergeProps(shared, { onBlur: leaveField }, own, { "aria-describedby": describedBy || undefined });
}

// Source: https://ui-sdk.dev/docs/react/components/select#api-reference
// Source: https://base-ui.com/react/components/field#api-reference
/** Opens as a sheet on small touch screens and as a popover elsewhere, unless `presentation` says otherwise. */
export function SelectRoot<T = string, Multiple extends boolean | undefined = false>(
  props: SelectPrimitive.SelectProps<T, Multiple> & { id?: string },
) {
  const { defaultValue, disabled, id, itemToValue, name, onValueChange, presentation = "auto", value } = props;
  const [ownValue, setOwnValue] = useState<T | T[] | null | undefined>(defaultValue);
  const chosen = value === undefined ? ownValue : value;
  const toKey = (item: T | null | undefined) => (item != null && itemToValue ? itemToValue(item) : itemKey(item));
  const track = (next: T | T[] | null, details: { canceled: boolean }) => {
    if (!details.canceled) setOwnValue(() => next);
  };
  return (
    <FieldPrimitive.Control
      disabled={disabled}
      id={id}
      name={name}
      render={(field: ComponentProps<"input">, state) => (
        <PartAttributesProvider attributes={(slot, own) => fieldPartProps(field, slot, own)} primitive={select}>
          <SelectPrimitive.Select<T, Multiple>
            {...props}
            {...mergeProps({ onValueChange: track }, { onValueChange })}
            disabled={state.disabled}
            presentation={presentation}
            {...(field.name === undefined ? {} : { name: field.name })}
          />
        </PartAttributesProvider>
      )}
      value={Array.isArray(chosen) ? chosen.map(toKey).join() : toKey(chosen)}
    />
  );
}

type Props<C extends ElementType> = Omit<ComponentProps<C>, "className" | "children"> & {
  children?: ReactNode;
  className?: string;
};

export function SelectGroup({ className, ...props }: Props<typeof SelectPrimitive.SelectGroup>) {
  return <SelectPrimitive.SelectGroup className={cn(!useInPhoneSheet() && "p-1", className)} {...props} />;
}

export function SelectValue({ className, ...props }: Props<typeof SelectPrimitive.SelectValue>) {
  return <SelectPrimitive.SelectValue className={cn("truncate", className)} {...props} />;
}

export function SelectLabel({ className, ...props }: Props<typeof SelectPrimitive.SelectGroupLabel>) {
  return (
    <SelectPrimitive.SelectGroupLabel
      className={cn(menuLabelClass, useInPhoneSheet() && "px-3 text-sm", className)}
      render={<div data-slot="select-label" />}
      {...props}
    />
  );
}

export function SelectSeparator({ className, ...props }: Props<typeof SelectPrimitive.SelectSeparator>) {
  return (
    <SelectPrimitive.SelectSeparator
      className={cn(menuSeparatorClass, useInPhoneSheet() && "-mx-2 my-2", className)}
      {...props}
    />
  );
}

export function SelectTrigger({
  className,
  size = "default",
  children,
  ...props
}: Props<typeof SelectPrimitive.SelectTrigger> & { size?: "sm" | "default" }) {
  return (
    <SelectPrimitive.SelectTrigger
      className={cn(
        "inline-flex min-w-44 items-center justify-between gap-2 rounded-md px-3 text-sm disabled:cursor-not-allowed disabled:bg-disabled-bg disabled:text-disabled-foreground aria-[invalid=true]:border-destructive aria-[invalid=true]:focus-visible:outline-destructive",
        size === "sm" ? "h-8 text-xs" : "h-9",
        controlBorderClass,
        focusRingClass,
        className,
      )}
      data-size={size}
      {...props}
    >
      {children}
      <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
    </SelectPrimitive.SelectTrigger>
  );
}

export function SelectContent({
  className,
  children,
  onKeyDown,
  sideOffset = 6,
  ...props
}: Props<typeof SelectPrimitive.SelectContent>) {
  const popoverClass = "max-h-(--available-height) min-w-(--anchor-width) overflow-y-auto p-1 outline-none";
  return (
    <SelectPrimitive.SelectContent
      className={({ presentation }) =>
        cn(presentation === "sheet" ? phoneSheetClass : [popoverClass, overlaySurfaceClass], className)
      }
      onKeyDown={(event) => {
        onKeyDown?.(event);
        // A Base UI dialog around the list would close on the same Escape.
        if (event.key === "Escape") event.stopPropagation();
      }}
      sideOffset={sideOffset}
      {...props}
    >
      {({ presentation }) => (presentation === "sheet" ? <PhoneSheetBody>{children}</PhoneSheetBody> : children)}
    </SelectPrimitive.SelectContent>
  );
}

export function SelectItem({ className, children, ...props }: Props<typeof SelectPrimitive.SelectItem>) {
  const sheetClass = useInPhoneSheet() && cn(phoneSheetRowClass, "data-[selected]:font-medium [&_svg]:size-5");
  return (
    <SelectPrimitive.SelectItem className={cn(menuItemClass, sheetClass, className)} {...props}>
      {children}
      <SelectPrimitive.SelectItemIndicator className="ms-auto flex items-center">
        <Check aria-hidden="true" className="size-4 shrink-0 text-foreground" />
      </SelectPrimitive.SelectItemIndicator>
    </SelectPrimitive.SelectItem>
  );
}

export function Select({
  label,
  items,
  ...props
}: Omit<SelectPrimitive.SelectSharedOptions, "items"> & {
  defaultValue?: string | null;
  label: string;
  items: readonly { value: string; label: string }[];
  onValueChange?: (value: string | null) => void;
  value?: string | null;
}) {
  return (
    <SelectRoot items={[...items]} {...props}>
      <SelectTrigger aria-label={label}>
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </SelectRoot>
  );
}
