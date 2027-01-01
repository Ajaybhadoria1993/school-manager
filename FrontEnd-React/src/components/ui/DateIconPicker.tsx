import { Calendar, DateField, DatePicker } from "@heroui/react";
import { parseDate, type CalendarDate } from "@internationalized/date";
import { I18nProvider } from "react-aria-components";
import { CalendarDays } from "lucide-react";
import { cn } from "../../utils/helpers";

function toCalendarDate(day: string | undefined): CalendarDate | null {
  if (!day) return null;
  try {
    return parseDate(day);
  } catch {
    return null;
  }
}

/**
 * Only the calendar icon of a date (2026-12-09, a table row that shows its date as text: "calendar double mat dikhao, icon par click karke calendar
 * khul jaye"): a click opens the calendar, a day picked changes the date. The typed day / month / year boxes of DateBox are not drawn (they stay in
 * the page for a screen reader and the keyboard, out of sight). `value` is "YYYY-MM-DD"; days outside `min` and `max` cannot be picked.
 */
export function DateIconPicker({
  label,
  value,
  onChange,
  min,
  max,
  invalid,
  unavailable,
  note,
  text,
  disabled,
}: {
  /** Names the icon and the calendar ("Change the day"). */
  label: string;
  value: string;
  onChange: (day: string) => void;
  min?: string;
  max?: string;
  invalid?: boolean;
  /** Days that cannot be picked (holidays), shown struck out in the calendar. */
  unavailable?: (day: string) => boolean;
  /** Said under the calendar: why its struck days cannot be picked. */
  note?: string;
  /** Words beside the icon ("20 Jan"), part of the same button. */
  text?: string;
  disabled?: boolean;
}) {
  return (
    <I18nProvider locale="en-IN">
      <DatePicker
        value={toCalendarDate(value)}
        onChange={(day) => onChange(day ? day.toString() : "")}
        minValue={toCalendarDate(min) ?? undefined}
        maxValue={toCalendarDate(max) ?? undefined}
        isInvalid={invalid}
        isDisabled={disabled}
        isDateUnavailable={unavailable ? (date) => unavailable(date.toString()) : undefined}
        granularity="day"
        shouldForceLeadingZeros
        aria-label={label}
        className="inline-flex"
      >
        {/* HeroUI draws the group as a white input box (background, border, shadow, 36px high, also on hover): only the icon is wanted. */}
        <DateField.Group className="inline-flex h-auto! overflow-visible! rounded-lg! border-0! bg-transparent! shadow-none! hover:bg-transparent! data-[hovered=true]:bg-transparent! data-[focus-within=true]:bg-transparent! data-[focus-within=true]:shadow-none!">
          <DateField.Input className="sr-only">{(segment) => <DateField.Segment segment={segment} />}</DateField.Input>
          <DatePicker.Trigger
            aria-label={label}
            className={cn(
              "inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border-0! bg-transparent! text-foreground-muted shadow-none! transition-colors hover:bg-primary-soft! hover:text-primary-deep focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20",
              text && "w-auto gap-1.5 px-2 text-xs font-semibold",
              invalid && "text-danger"
            )}
          >
            <CalendarDays className="size-4 shrink-0" aria-hidden />
            {text}
          </DatePicker.Trigger>
        </DateField.Group>
        <DatePicker.Popover className="rounded-xl border border-border bg-surface p-3 shadow-float">
          <Calendar aria-label={label}>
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
    </I18nProvider>
  );
}
