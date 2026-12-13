import { dashboardPresets, type Days, type RangeTab } from "../../../utils/dashboardRange";
import type { PeriodKind } from "../../../utils/dateRange";
import { DateTabs } from "../../ui/DateTabs";

const TAB_OF: Record<PeriodKind, RangeTab> = { day: "today", week: "week", month: "month", year: "year", custom: "custom" };

/**
 * The days the home page looks at (2026-11-10): the day with arrows, This Week, This Month, This Year and Custom (any days, from the window
 * "Select date range"). Since 2026-12-12 it is the app's one date line (`DateTabs`), so every page looks and steps the same; a week is Monday to
 * Sunday here.
 */
export function DateFilter({
  days,
  today,
  onDays,
}: {
  days: Days;
  /** The day in India, for the words Today / Yesterday. */
  today: string;
  onDays: (days: Days, tab: RangeTab) => void;
}) {
  return <DateTabs label="Days" range={days} today={today} presets={dashboardPresets(today)} onChange={(next, kind) => onDays(next, TAB_OF[kind])} />;
}
