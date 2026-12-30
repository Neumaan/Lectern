import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox";
import { Radio as RadioPrimitive } from "@base-ui/react/radio";
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group";
import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { Check } from "lucide-react";
import { formatCopy, formatNumber } from "@acme/config";
import type { ComponentProps } from "react";
import { useUiLabels, useUiLocalization } from "./ui-kit.tsx";
import { cn, controlBorderClass, focusRingClass } from "./utils.ts";

export function Checkbox({ className, ...props }: ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      className={cn(
        "flex size-5 shrink-0 items-center justify-center rounded-sm data-[checked]:border-primary data-[checked]:bg-primary data-[checked]:text-primary-foreground",
        controlBorderClass,
        focusRingClass,
        className,
      )}
      data-slot="checkbox"
      {...props}
    >
      <CheckboxPrimitive.Indicator className="flex items-center justify-center">
        <Check aria-hidden="true" className="size-3.5" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export function Switch({ className, ...props }: ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        "inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-input bg-muted p-0.5 transition-colors data-[checked]:border-primary data-[checked]:bg-primary",
        focusRingClass,
        className,
      )}
      data-slot="switch"
      {...props}
    >
      <SwitchPrimitive.Thumb className="size-4.5 rounded-full bg-surface-elevated transition-transform data-[checked]:translate-x-5 rtl:data-[checked]:-translate-x-5" />
    </SwitchPrimitive.Root>
  );
}

export function RadioGroup({ className, ...props }: ComponentProps<typeof RadioGroupPrimitive>) {
  return <RadioGroupPrimitive className={cn("grid gap-2", className)} data-slot="radio-group" {...props} />;
}

export function RadioGroupItem({ className, ...props }: ComponentProps<typeof RadioPrimitive.Root>) {
  return (
    <RadioPrimitive.Root
      className={cn(
        "flex size-5 shrink-0 items-center justify-center rounded-full",
        controlBorderClass,
        focusRingClass,
        className,
      )}
      data-slot="radio-group-item"
      {...props}
    >
      <RadioPrimitive.Indicator className="size-2.5 rounded-full bg-primary" />
    </RadioPrimitive.Root>
  );
}

function sliderThumbIndices(value: unknown, defaultValue: unknown) {
  const source = value ?? defaultValue;
  if (Array.isArray(source)) {
    return Array.from({ length: Math.max(source.length, 1) }, (_item, index) => index);
  }
  return [0];
}

/** Names each thumb of a range by its position, written in the configured locale's digits. */
function useSliderThumbLabel(count: number, ariaLabel: string | undefined) {
  const labels = useUiLabels();
  const localization = useUiLocalization();
  return (index: number) => {
    if (count === 1) return ariaLabel;
    const position = formatNumber(index + 1, localization);
    if (ariaLabel === undefined) return formatCopy(labels.sliderThumb, { index: position });
    return formatCopy(labels.labelledSliderThumb, { label: ariaLabel, index: position });
  };
}

const sliderThumbClass = cn(
  "block size-4 shrink-0 rounded-full border-2 border-primary bg-surface-elevated transition-colors data-[disabled]:cursor-not-allowed data-[disabled]:border-disabled-foreground data-[disabled]:bg-disabled-bg",
  focusRingClass,
);

export function Slider({
  className,
  value,
  defaultValue,
  "aria-label": ariaLabel,
  ...props
}: ComponentProps<typeof SliderPrimitive.Root>) {
  const thumbIndices = sliderThumbIndices(value, defaultValue);
  const thumbLabel = useSliderThumbLabel(thumbIndices.length, ariaLabel);
  return (
    <SliderPrimitive.Root
      aria-label={ariaLabel}
      className={cn(
        "group/slider w-full py-2 data-[disabled]:opacity-50 data-[orientation=vertical]:h-full data-[orientation=vertical]:min-h-36 data-[orientation=vertical]:w-auto data-[orientation=vertical]:px-2 data-[orientation=vertical]:py-0",
        className,
      )}
      // A drag that starts here must not also move a drawer around the slider.
      data-drawer-no-drag=""
      data-slot="slider"
      defaultValue={defaultValue}
      value={value}
      {...props}
    >
      <SliderPrimitive.Control className="relative flex touch-none items-center select-none data-[disabled]:cursor-not-allowed data-[orientation=vertical]:h-full data-[orientation=vertical]:flex-col">
        <SliderPrimitive.Track className="relative h-1.5 w-full rounded-full bg-muted data-[orientation=vertical]:h-full data-[orientation=vertical]:w-1.5">
          <SliderPrimitive.Indicator className="absolute h-full rounded-full bg-primary data-[orientation=vertical]:h-auto data-[orientation=vertical]:w-full" />
          {thumbIndices.map((index) => (
            <SliderPrimitive.Thumb
              key={index}
              aria-label={thumbLabel(index)}
              className={sliderThumbClass}
              index={index}
            />
          ))}
        </SliderPrimitive.Track>
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}
