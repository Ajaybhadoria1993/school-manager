import { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import type { DateRange } from "../../types";
import { rangeLabel, todayLabel } from "../../utils/dashboardRange";
import { hasLater, monthYear, periodKind, stepRange, yearOf, type PeriodKind, type PickerPreset } from "../../utils/dateRange";
import { cn } from "../../utils/helpers";
import { DateRangeModal } from "./DateRangeModal";

const NAMES: Record<Exclude<PeriodKind, "custom">, string> = { day: "Today", week: "This Week", month: "This Month", year: "This Year" };
const KINDS = ["day", "week", "month", "year"] as const;

const arrow =
  "flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-surface-muted text-primary-deep shadow-sm transition-all hover:bg-primary hover:text-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/25 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-surface-muted disabled:hover:text-primary-deep";

/** What the open tab says: "Today, 12 Dec", "Wed, 16 Dec", "14 Dec – 20 Dec", "December 2026", "2026-27". */
const openLabel = (kind: PeriodKind, range: DateRange, today: string) =>
  kind === "day" ? todayLabel(range.from, today) : kind === "month" ? monthYear(range.from) : kind === "year" ? `${range.from.slice(0, 4)}-${range.to.slice(2, 4)}` : rangeLabel(range);

/**
 * The days a page looks at, in one line (2026-12-12, owner's picture): ‹ Wed, 16 Dec › · This Week · This Month · This Year · Custom. The open
 * one is filled and has the arrows beside it: a day, a week, a month or a year back and forward. Custom opens the window "Select date range"
 * (ready-made ranges and a calendar). The phone app has the same line. Two pages' controls are made of it: `DateRangeControl` (attendance,
 * expenses, the day book) and the home page's `DateFilter`.
 */
export function DateTabs({
  range,
  today,
  presets,
  noFuture = false,
  label,
  stepName = (kind) => (kind === "custom" ? "days" : kind),
  customName,
  onChange,
  onAll,
  className,
}: {
  /** null: every day (only with `onAll`). */
  range: DateRange | null;
  /** The day in India. */
  today: string;
  /** The ready-made ranges; the This Week tab is the one called "week" (Monday to Saturday for attendance, to Sunday for money). */
  presets: PickerPreset[];
  noFuture?: boolean;
  label: string;
  /** What the arrows step by, in their names ("Previous day"). */
  stepName?: (kind: PeriodKind) => string;
  /** The name of the Custom button when it is not the open one. */
  customName?: string;
  onChange: (range: DateRange, kind: PeriodKind) => void;
  /** Shows "All" first: a list that is not about some days until a day is chosen. */
  onAll?: () => void;
  className?: string;
}) {
  const [choosing, setChoosing] = useState(false);
  const open = useRef<HTMLDivElement>(null);
  const kind = range && periodKind(range);
  const canLater = !noFuture || !range || hasLater(range, today);

  // On a narrow screen the line scrolls: the open tab is brought into it.
  useEffect(() => {
    open.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [range?.from, range?.to]);

  const daysOf = (k: (typeof KINDS)[number]): DateRange => {
    if (k === "year") return yearOf(today);
    const found = presets.find((p) => p.id === (k === "day" ? "today" : k));
    return found ? { from: found.from, to: found.to } : { from: today, to: today };
  };
  const step = (dir: -1 | 1) => range && kind && onChange(stepRange(range, dir), kind);
  const look = (on: boolean) =>
    cn(
      "inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] px-3 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/25 sm:px-3.5 sm:text-sm",
      on ? "bg-primary font-semibold text-primary-foreground shadow-sm shadow-primary/25" : "font-normal text-foreground-muted hover:text-foreground"
    );

  const tab = (k: PeriodKind) => {
    const on = kind === k;
    const custom = k === "custom";
    const text = on && range ? openLabel(k, range, today) : custom ? "Custom" : NAMES[k];
    const pill = (
      <button
        key={k}
        type="button"
        aria-pressed={on}
        aria-haspopup={custom ? "dialog" : undefined}
        aria-label={custom ? customName : undefined}
        onClick={() => (custom ? setChoosing(true) : onChange(daysOf(k), k))}
        className={look(on)}
      >
        {text}
        {custom && <CalendarDays className="size-4 shrink-0" aria-hidden />}
      </button>
    );
    if (!on) return pill;
    const name = stepName(k);
    return (
      <div key={k} ref={open} className="flex shrink-0 items-center gap-1">
        <button type="button" aria-label={`Previous ${name}`} title={`Previous ${name}`} onClick={() => step(-1)} className={arrow}>
          <ChevronLeft className="size-4" strokeWidth={2.5} aria-hidden />
        </button>
        {pill}
        <button type="button" aria-label={`Next ${name}`} title={`Next ${name}`} disabled={!canLater} onClick={() => step(1)} className={arrow}>
          <ChevronRight className="size-4" strokeWidth={2.5} aria-hidden />
        </button>
      </div>
    );
  };

  return (
    <>
      <div role="group" aria-label={label} className={cn("flex w-full max-w-full items-center gap-0.5 overflow-x-auto rounded-xl border border-border bg-surface p-1 shadow-card sm:w-auto sm:gap-1", className)}>
        {onAll && (
          <button type="button" aria-pressed={!range} aria-label="All days" onClick={onAll} className={look(!range)}>
            All
          </button>
        )}
        {KINDS.map(tab)}
        {tab("custom")}
      </div>
      {choosing && (
        <DateRangeModal
          range={range ?? { from: today, to: today }}
          today={today}
          max={noFuture ? today : undefined}
          presets={presets}
          onApply={(next) => {
            setChoosing(false);
            onChange(next, periodKind(next));
          }}
          onClose={() => setChoosing(false)}
        />
      )}
    </>
  );
}
