import { formatCalendarDate } from "@acme/config";
import { useState, type ReactNode } from "react";
import { DayPicker, type DateRange, type DayPickerProps } from "react-day-picker";
import { Button } from "./button.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "./popovers.tsx";
import { useUiLabels, useUiLocalization } from "./ui-kit.tsx";
import { cn, focusRingClass } from "./utils.ts";

/** DayPicker hands out local midnights. Each is read as the calendar day it names, so no time zone can move it. */
function calendarDay(date: Date) {
  return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
}

function dayNamer(locale: string, options: Intl.DateTimeFormatOptions) {
  const format = new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" });
  return (date: Date) => format.format(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
}

/** The calendar's month, weekday and day names in the configured locale, and its steps in the published labels. */
function useCalendarText() {
  const labels = useUiLabels();
  const localization = useUiLocalization();
  const caption = dayNamer(localization.locale, { month: "long", year: "numeric" });
  return {
    lang: localization.locale,
    formatters: { formatCaption: caption, formatWeekdayName: dayNamer(localization.locale, { weekday: "short" }) },
    labels: {
      labelDayButton: (date: Date) => formatCalendarDate(calendarDay(date), localization),
      labelGrid: caption,
      labelNav: () => labels.calendarNavigation,
      labelWeekday: dayNamer(localization.locale, { weekday: "long" }),
      labelPrevious: () => labels.previousMonth,
      labelNext: () => labels.nextMonth,
    },
  };
}

type CalendarText = ReturnType<typeof useCalendarText>;

const navButtonClass = cn(
  "inline-flex size-7 items-center justify-center rounded-sm border border-border bg-background text-foreground hover:bg-accent",
  focusRingClass,
);

const calendarClassNames = {
  month_caption: "mb-2 text-center text-sm font-medium tabular-nums text-foreground",
  nav: "flex items-center justify-between gap-1 pb-1",
  button_previous: navButtonClass,
  button_next: navButtonClass,
  weekdays: "grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground",
  week: "grid grid-cols-7 gap-1",
  day_button: "size-8 rounded-sm text-xs tabular-nums text-foreground hover:bg-accent",
  selected: "rounded-sm bg-primary text-primary-foreground",
  outside: "text-muted-foreground opacity-50",
  today: "font-semibold underline underline-offset-2",
  disabled: "pointer-events-none opacity-40",
  range_start: "rounded-s-sm bg-primary text-primary-foreground",
  range_middle: "bg-selection-soft text-foreground",
  range_end: "rounded-e-sm bg-primary text-primary-foreground",
};

type CalendarSharedProps = {
  hideNavigation?: boolean;
  className?: string;
  disabled?: DayPickerProps["disabled"];
  onMonthChange?: (month: Date) => void;
};

type DaySelection = {
  year: number;
  month: number;
  selectedDay?: number;
  /** The full local date distinguishes the same day number in different months. */
  onSelectDay: (day: number, date: Date) => void;
};

type LegacyCalendarProps = CalendarSharedProps & DaySelection & { mode?: undefined };

type SingleDateCalendarProps = CalendarSharedProps & {
  mode: "single";
  defaultMonth?: Date;
  month?: Date;
  selected?: Date;
  onSelect?: (date: Date | undefined) => void;
};

type RangeDateCalendarProps = CalendarSharedProps & {
  mode: "range";
  month?: Date;
  selected?: DateRange;
  onSelect?: (range: DateRange | undefined) => void;
};

export type CalendarProps = LegacyCalendarProps | SingleDateCalendarProps | RangeDateCalendarProps;

function CalendarFrame({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn("w-fit rounded-md border border-border bg-surface-elevated p-3", className)}
      data-slot="calendar"
    >
      {children}
    </div>
  );
}

function sharedPickerProps(props: CalendarSharedProps, text: CalendarText) {
  return {
    ...text,
    classNames: calendarClassNames,
    hideNavigation: props.hideNavigation ?? false,
    ...(props.disabled === undefined ? {} : { disabled: props.disabled }),
    ...(props.onMonthChange === undefined ? {} : { onMonthChange: props.onMonthChange }),
  };
}

function optionalSelectProps<S>(selected: S | undefined, onSelect: ((value: S | undefined) => void) | undefined) {
  return {
    ...(onSelect === undefined ? {} : { onSelect }),
    ...(selected === undefined ? {} : { selected }),
  };
}

// Source: https://ui.shadcn.com/docs/components/base/calendar#api-reference
export function Calendar(props: CalendarProps) {
  const text = useCalendarText();
  if (props.mode === "range" || props.mode === "single") {
    const base = {
      ...sharedPickerProps(props, text),
      ...(props.month === undefined ? {} : { month: props.month }),
    };
    const picker =
      props.mode === "range" ? (
        <DayPicker {...base} mode="range" {...optionalSelectProps(props.selected, props.onSelect)} />
      ) : (
        <DayPicker
          {...base}
          mode="single"
          {...(props.defaultMonth === undefined ? {} : { defaultMonth: props.defaultMonth })}
          {...optionalSelectProps(props.selected, props.onSelect)}
        />
      );
    return (
      <CalendarFrame {...(props.className === undefined ? {} : { className: props.className })}>
        {picker}
      </CalendarFrame>
    );
  }
  return <LegacyCalendar key={`${props.year}-${props.month}`} text={text} {...props} />;
}

function useDaySelection({ year, month, selectedDay, onSelectDay }: DaySelection) {
  const [picked, setPicked] = useState<{ year: number; month: number; date: Date }>();
  // Day-only consumers keep the month they chose until the controlled value changes.
  if (picked && (picked.year !== year || picked.month !== month || picked.date.getDate() !== selectedDay))
    setPicked(undefined);
  const selected =
    selectedDay === undefined ? undefined : (picked?.date ?? new Date(year, month - 1, selectedDay));
  function select(date: Date) {
    setPicked({ year, month, date });
    onSelectDay(date.getDate(), date);
  }
  return { selected, select };
}

function LegacyCalendar({ text, ...props }: LegacyCalendarProps & { text: CalendarText }) {
  const { year, month, className } = props;
  const { selected, select } = useDaySelection(props);
  return (
    <CalendarFrame {...(className === undefined ? {} : { className })}>
      <DayPicker
        {...sharedPickerProps(props, text)}
        mode="single"
        defaultMonth={new Date(year, month - 1, 1)}
        onSelect={(date) => {
          if (date !== undefined) select(date);
        }}
        selected={selected}
      />
    </CalendarFrame>
  );
}

export type DatePickerProps = DaySelection & {
  placeholder?: string;
  hideNavigation?: boolean;
};

export function DatePicker(props: DatePickerProps) {
  const { placeholder, hideNavigation = false } = props;
  const { selected, select } = useDaySelection(props);
  const [open, setOpen] = useState(false);
  const labels = useUiLabels();
  const localization = useUiLocalization();
  const display =
    selected === undefined
      ? (placeholder ?? labels.selectDate)
      : formatCalendarDate(calendarDay(selected), localization);
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger render={<Button variant="outline">{display}</Button>} />
      <PopoverContent className="w-auto p-0">
        <Calendar
          hideNavigation={hideNavigation}
          mode="single"
          defaultMonth={selected ?? new Date(props.year, props.month - 1, 1)}
          {...(selected === undefined ? {} : { selected })}
          onSelect={(date) => {
            if (date === undefined) return;
            select(date);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
