import type { DateRange } from "../../types";
import { pickerPresets, rangeText, type PickerPreset } from "../../utils/dateRange";
import { todayInIndia } from "../../utils/students";
import { DateTabs } from "./DateTabs";

/**
 * The date filter of the pages that look at some days (attendance, expenses, the day book): `DateTabs`. Until 2026-12-12 it was a box between
 * two arrows; the owner asked for the line of the home page everywhere. `noFuture`: attendance and money of days to come are not a thing to look
 * at, so the later arrow stops at today and the calendar greys the days after it. `today` is the day in India (tests give their own).
 */
export function DateRangeControl({
  range,
  onChange,
  noFuture = false,
  today = todayInIndia(),
  presets = pickerPresets(today),
  className,
}: {
  range: DateRange;
  onChange: (range: DateRange) => void;
  noFuture?: boolean;
  today?: string;
  /** Other ready-made ranges than the usual (money and the school's home page count a week Monday to Sunday). */
  presets?: PickerPreset[];
  className?: string;
}) {
  return (
    <DateTabs
      label="Dates"
      range={range}
      today={today}
      presets={presets}
      noFuture={noFuture}
      stepName={() => "period"}
      customName={`Custom: ${rangeText(range)}`}
      onChange={(next) => onChange(next)}
      className={className}
    />
  );
}
