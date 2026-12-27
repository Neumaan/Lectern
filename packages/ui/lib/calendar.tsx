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

type LegacyCalendarProps = CalendarSharedProps & {
  mode?: undefined;
  year: number;
  month: number;
  selectedDay?: number;
  onSelectDay: (day: number) => void;
};

type SingleDateCalendarProps = CalendarSharedProps & {
  mode: "single";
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
        <DayPicker {...base} mode="single" {...optionalSelectProps(props.selected, props.onSelect)} />
      );
    return (
      <CalendarFrame {...(props.className === undefined ? {} : { className: props.className })}>
        {picker}
      </CalendarFrame>
    );
  }
  return <LegacyCalendar text={text} {...props} />;
}

function LegacyCalendar({ text, ...props }: LegacyCalendarProps & { text: CalendarText }) {
  const { year, month, selectedDay, onSelectDay, className, onMonthChange } = props;
  const key = `${year}-${month}`;
  const [navOverride, setNavOverride] = useState<{ key: string; date: Date } | undefined>();
  const displayedMonth = navOverride?.key === key ? navOverride.date : new Date(year, month - 1, 1);

  const selected = selectedDay === undefined ? undefined : new Date(year, month - 1, selectedDay);
  const handleMonthChange = (next: Date) => {
    setNavOverride({ key, date: next });
    onMonthChange?.(next);
  };

  return (
    <CalendarFrame {...(className === undefined ? {} : { className })}>
      <DayPicker
        {...sharedPickerProps({ ...props, onMonthChange: handleMonthChange }, text)}
        mode="single"
        month={displayedMonth}
        onSelect={(date) => {
          if (date !== undefined) onSelectDay(date.getDate());
        }}
        selected={selected}
      />
    </CalendarFrame>
  );
}

export type DatePickerProps = {
  year: number;
  month: number;
  selectedDay?: number;
  onSelectDay: (day: number) => void;
  placeholder?: string;
  hideNavigation?: boolean;
};

export function DatePicker({
  year,
  month,
  selectedDay,
  onSelectDay,
  placeholder,
  hideNavigation = false,
}: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const labels = useUiLabels();
  const localization = useUiLocalization();
  const display =
    selectedDay === undefined
      ? (placeholder ?? labels.selectDate)
      : formatCalendarDate({ year, month, day: selectedDay }, localization);
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger render={<Button variant="outline">{display}</Button>} />
      <PopoverContent className="w-auto p-0">
        <Calendar
          hideNavigation={hideNavigation}
          month={month}
          onSelectDay={(day) => {
            onSelectDay(day);
            setOpen(false);
          }}
          {...(selectedDay === undefined ? {} : { selectedDay })}
          year={year}
        />
      </PopoverContent>
    </Popover>
  );
}
