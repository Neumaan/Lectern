import { OTPField as OTPFieldPrimitive } from "@base-ui/react/otp-field";
import { Minus } from "lucide-react";
import { useId, type ComponentProps } from "react";
import { cn, controlBorderClass, focusRingClass } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/input-otp#api-reference
// Source: https://base-ui.com/react/components/otp-field#api-reference
function otpDigitProps(index: number, firstInputId: string, ariaLabel: string | undefined) {
  if (index === 0) return { id: firstInputId };
  return { "aria-label": ariaLabel === undefined ? `Digit ${index + 1}` : `${ariaLabel}, digit ${index + 1}` };
}

export function InputOtp({
  length,
  className,
  "aria-label": ariaLabel,
  ...props
}: ComponentProps<typeof OTPFieldPrimitive.Root>) {
  const firstInputId = useId();
  return (
    <>
      {ariaLabel !== undefined && (
        <label className="sr-only" htmlFor={firstInputId}>
          {ariaLabel}
        </label>
      )}
      <OTPFieldPrimitive.Root
        aria-label={ariaLabel}
        className={cn("flex items-center gap-2", className)}
        data-slot="input-otp"
        length={length}
        {...props}
      >
        {Array.from({ length }, (_item, index) => (
          <OTPFieldPrimitive.Input
            key={index}
            {...otpDigitProps(index, firstInputId, ariaLabel)}
            className={cn(
              "size-10 rounded-md text-center font-mono text-base tabular-nums focus-visible:z-10 disabled:cursor-not-allowed disabled:bg-disabled-bg disabled:text-disabled-foreground aria-[invalid=true]:border-destructive",
              controlBorderClass,
              focusRingClass,
            )}
          />
        ))}
      </OTPFieldPrimitive.Root>
    </>
  );
}

export function InputOTP({
  className,
  id,
  "aria-label": ariaLabel,
  ...props
}: ComponentProps<typeof OTPFieldPrimitive.Root>) {
  const generatedId = useId();
  const firstInputId = id ?? generatedId;
  return (
    <>
      {ariaLabel !== undefined && (
        <label className="sr-only" htmlFor={firstInputId}>
          {ariaLabel}
        </label>
      )}
      <OTPFieldPrimitive.Root
        aria-label={ariaLabel}
        className={cn("flex items-center gap-2 has-[:disabled]:opacity-50", className)}
        data-slot="input-otp"
        id={firstInputId}
        {...props}
      />
    </>
  );
}

export function InputOTPGroup({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("flex items-center gap-1.5", className)} data-slot="input-otp-group" {...props} />;
}

export function InputOTPSlot({ className, ...props }: ComponentProps<typeof OTPFieldPrimitive.Input>) {
  return (
    <OTPFieldPrimitive.Input
      className={cn(
        "size-10 rounded-md text-center font-mono text-base tabular-nums focus-visible:z-10 disabled:cursor-not-allowed disabled:bg-disabled-bg disabled:text-disabled-foreground aria-[invalid=true]:border-destructive",
        controlBorderClass,
        focusRingClass,
        className,
      )}
      data-slot="input-otp-slot"
      {...props}
    />
  );
}

export function InputOTPSeparator({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      aria-hidden="true"
      className={cn("flex items-center justify-center text-muted-foreground", className)}
      data-slot="input-otp-separator"
      {...props}
    >
      <Minus aria-hidden="true" className="size-4" />
    </span>
  );
}
