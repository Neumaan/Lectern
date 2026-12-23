import { Input as InputPrimitive } from "@base-ui/react/input";
import { ChevronDown } from "lucide-react";
import type { ComponentProps } from "react";
import { cn, controlBorderClass, focusRingClass } from "./utils.ts";

export function Label({ className, htmlFor, children, ...props }: ComponentProps<"label">) {
  return (
    <label
      className={cn("text-sm font-medium leading-tight text-foreground select-none", className)}
      data-slot="label"
      htmlFor={htmlFor}
      {...props}
    >
      {children}
    </label>
  );
}

export function Input({ className, type = "text", ...props }: ComponentProps<typeof InputPrimitive>) {
  return (
    <InputPrimitive
      className={cn(
        "h-9 w-full rounded-md px-3 text-sm placeholder:text-muted-foreground file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground disabled:cursor-not-allowed disabled:bg-disabled-bg disabled:text-disabled-foreground aria-[invalid=true]:border-destructive aria-[invalid=true]:focus-visible:outline-destructive",
        controlBorderClass,
        focusRingClass,
        className,
      )}
      data-slot="input"
      type={type}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(
        "min-h-20 w-full rounded-md px-3 py-2 text-sm placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:bg-disabled-bg disabled:text-disabled-foreground aria-[invalid=true]:border-destructive aria-[invalid=true]:focus-visible:outline-destructive",
        controlBorderClass,
        focusRingClass,
        className,
      )}
      data-slot="textarea"
      {...props}
    />
  );
}

export function NativeSelect({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <div className="relative inline-flex w-full items-center" data-slot="native-select-wrapper">
      <select
        className={cn(
          "h-9 w-full appearance-none rounded-md ps-3 pe-8 text-sm disabled:cursor-not-allowed disabled:bg-disabled-bg disabled:text-disabled-foreground",
          controlBorderClass,
          focusRingClass,
          className,
        )}
        data-slot="native-select"
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute end-2.5 size-4 text-muted-foreground"
      />
    </div>
  );
}
