import { useRef } from "react";
import { Calendar, DateField, DatePicker } from "@heroui/react";
import { parseDate, type CalendarDate } from "@internationalized/date";
import { I18nProvider } from "react-aria-components";
import { CalendarDays, X } from "lucide-react";
import { cn } from "../../utils/helpers";
import { controlHeight, useControlStyle } from "./Input";

/** A day as the app keeps it ("2026-11-03"), as the calendar's own date; nothing for an empty or broken one. */
function toCalendarDate(day: string | undefined): CalendarDate | null {
  if (!day) return null;
  try {
    return parseDate(day);
  } catch {
    return null;
  }
}

export interface DateShortcut {
  label: string;
  /** The day it sets, "2026-11-03". */
  value: string;
}

/**
 * A date box: day, month and year typed in place (the way dates are written in India: 03 / 11 / 2026), or picked in HeroUI's calendar
 * (the one calendar icon, a tinted button at the right; its heading opens a year list, for a date of birth). No second calendar icon at
 * the left (2026-12-27, owner: two icons left the user asking which one opens the calendar). `value` is "YYYY-MM-DD" or "" for none. `shortcuts`
 * are days set in one click (Today, Tomorrow...), shown under the box. `id` is the Field's: the label names the box, and the
 * cursor can be put in it from outside (`document.getElementById(id).focus()` lands in the first part).
 */
export function DateBox({
  id,
  label,
  value,
  onChange,
  onBlur,
  min,
  max,
  unavailable,
  note,
  invalid,
  shortcuts,
  compact = false,
  clearable = true,
}: {
  /** For a box in a narrow line, such as a row of a table: without the clear button. */
  compact?: boolean;
  /** `false`: no clear button, at the usual height (a day that must always be chosen, like the one a register is opened on). */
  clearable?: boolean;
  id: string;
  /** The words of the label, for the calendar and the clear button ("Clear joining date"). */
  label: string;
  value: string;
  onChange: (day: string) => void;
  onBlur?: () => void;
  min?: string;
  max?: string;
  /** Days that cannot be picked, shown struck out in the calendar. */
  unavailable?: (day: string) => boolean;
  /** Said under the calendar: why its struck days cannot be picked. */
  note?: string;
  invalid?: boolean;
  shortcuts?: readonly DateShortcut[];
}) {
  const style = useControlStyle();
  const wrapper = useRef<HTMLDivElement>(null);

  return (
    <I18nProvider locale="en-IN">
      <div
        id={id}
        ref={wrapper}
        tabIndex={-1}
        className="outline-none"
        // The Field's label and error point at `id`: focusing the wrapper puts the cursor in the day.
        onFocus={(e) => {
          if (e.target === wrapper.current) wrapper.current?.querySelector<HTMLElement>('[role="spinbutton"]')?.focus();
        }}
        onBlur={(e) => {
          if (!wrapper.current?.contains(e.relatedTarget as Node | null)) onBlur?.();
        }}
      >
        <DatePicker
          value={toCalendarDate(value)}
          onChange={(day) => onChange(day ? day.toString() : "")}
          minValue={toCalendarDate(min) ?? undefined}
          maxValue={toCalendarDate(max) ?? undefined}
          isDateUnavailable={unavailable ? (date) => unavailable(date.toString()) : undefined}
          isInvalid={invalid}
          granularity="day"
          shouldForceLeadingZeros
          aria-labelledby={`${id}-label`}
          aria-describedby={invalid ? `${id}-error` : undefined}
          className="group w-full"
        >
          <DateField.Group
            fullWidth
            className={cn(
              "relative flex w-full items-center gap-1 rounded-lg border pr-1.5 text-sm text-foreground shadow-none transition-all",
              controlHeight(style),
              "pl-3",
              style === "filled"
                ? "border-transparent bg-primary-soft focus-within:border-primary focus-within:bg-surface focus-within:ring-4 focus-within:ring-primary/15"
                : style === "soft"
                  ? "rounded-xl border-border bg-white text-[15px] shadow-card hover:border-primary/40! focus-within:border-primary! focus-within:ring-4 focus-within:ring-primary/15 group-data-[invalid=true]:border-danger!"
                : style === "round"
                  ? "rounded-xl border-border bg-surface shadow-card hover:border-primary/40! focus-within:border-primary! focus-within:ring-4 focus-within:ring-primary/15 group-data-[invalid=true]:border-danger!"
                : style === "boxed"
                  ? "rounded-[10px] border-foreground/60! bg-surface text-[15px] hover:border-foreground/80! focus-within:border-primary! focus-within:ring-4 focus-within:ring-primary/15 group-data-[invalid=true]:border-danger!"
                  : "border-border bg-surface focus-within:border-primary focus-within:ring-4 focus-within:ring-primary/15",
              "group-data-[invalid=true]:border-danger group-data-[invalid=true]:ring-2 group-data-[invalid=true]:ring-danger/30"
            )}
          >
            {/* px-0 and me-0: HeroUI's own spacing, added to ours, pushed the calendar button over the year in a narrow box. */}
            <DateField.Input className="flex min-w-0 flex-1 items-center px-0">
              {(segment) => (
                <DateField.Segment
                  segment={segment}
                  className="rounded px-0.5 tabular-nums text-foreground outline-none focus:bg-primary-soft focus:text-primary-deep data-[placeholder=true]:text-[#94a3b8] data-[type=literal]:px-0 data-[type=literal]:text-foreground-muted"
                />
              )}
            </DateField.Input>
            <DateField.Suffix className="me-0 flex shrink-0 items-center gap-0.5">
              {value && !compact && clearable && (
                <button
                  type="button"
                  aria-label={`Clear ${label.toLowerCase()}`}
                  title="Clear"
                  onClick={() => onChange("")}
                  className="flex size-7 cursor-pointer items-center justify-center rounded-md text-foreground-muted transition-colors hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              )}
              <DatePicker.Trigger
                className="flex size-8 cursor-pointer items-center justify-center rounded-md bg-primary-soft text-primary transition-colors hover:bg-primary hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
              >
                <CalendarDays className="size-4" aria-hidden />
              </DatePicker.Trigger>
            </DateField.Suffix>
          </DateField.Group>
          <DatePicker.Popover className="rounded-xl border border-border bg-surface p-3 shadow-float">
            {/* Said here too: the calendar has its own first and last day (1900 to 2099), which stood over the box's. */}
            <Calendar aria-label={label} {...(toCalendarDate(min) ? { minValue: toCalendarDate(min)! } : {})} {...(toCalendarDate(max) ? { maxValue: toCalendarDate(max)! } : {})}>
              <Calendar.Header>
                <Calendar.YearPickerTrigger>
                  <Calendar.YearPickerTriggerHeading />
                  <Calendar.YearPickerTriggerIndicator />
                </Calendar.YearPickerTrigger>
                <Calendar.NavButton slot="previous" />
                <Calendar.NavButton slot="next" />
              </Calendar.Header>
              <Calendar.Grid>
                <Calendar.GridHeader>{(day) => <Calendar.HeaderCell>{day}</Calendar.HeaderCell>}</Calendar.GridHeader>
                <Calendar.GridBody>{(date) => <Calendar.Cell date={date} />}</Calendar.GridBody>
              </Calendar.Grid>
              <Calendar.YearPickerGrid>
                <Calendar.YearPickerGridBody />
              </Calendar.YearPickerGrid>
            </Calendar>
            {note && <p className="mt-2 max-w-64 text-xs font-medium text-foreground-muted">{note}</p>}
          </DatePicker.Popover>
        </DatePicker>

        {shortcuts && shortcuts.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {shortcuts.map((s) => {
              const on = s.value === value;
              return (
                <button
                  key={s.value}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onChange(s.value)}
                  className={cn(
                    "h-7 cursor-pointer rounded-md border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20",
                    on ? "border-transparent bg-primary-soft text-primary-deep ring-2 ring-inset ring-primary/25" : "border-border bg-surface text-foreground-muted hover:border-primary/50 hover:text-foreground"
                  )}
                >
                  {s.label}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </I18nProvider>
  );
}
