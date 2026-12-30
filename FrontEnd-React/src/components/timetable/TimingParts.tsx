import { clock12 } from "../../utils/clock";
import type { ReactNode } from "react";
import { CalendarDays, Hourglass, Minus, Plus, UsersRound, UtensilsCrossed, type LucideIcon } from "lucide-react";
import { DAY_WORDS, clockToMinutes, formatMinutes, withoutArrival, type DayOf } from "../../utils/timings";
import { cn } from "../../utils/helpers";
import { TONES, type Tone } from "../../constants/tones";
import type { Slot } from "../../types";

/**
 * The small pieces of the timings pages, in the look of the reference pictures (2026-11-22): a number with − and + on its sides (the number is
 * still a box to type in, with the same name, so typing works as before), a switch (a real checkbox underneath), a row that a switch turns on,
 * the day as one bar of periods and breaks whose widths follow their minutes ("Your day at a glance"), and a thin bar of the same for a card.
 */

/**
 * − [ 40 min ] +: the middle is a number box (its `label` is its name); − and + step by `step` (minutes go by 5, 2026-11-22), to the next whole step
 * (42 and + is 45), inside `min`..`max`. An empty box is 0, shown empty.
 */
export function Stepper({ id, label, value, min, max, unit, step: by = 1, onChange }: { id: string; label: string; value: number; min: number; max: number; unit?: string; step?: number; onChange: (next: number) => void }) {
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  const up = (v: number) => clamp(Math.floor((v || 0) / by) * by + by);
  const down = (v: number) => clamp(Math.ceil((v || min) / by) * by - by);
  const step =
    "flex w-10 shrink-0 cursor-pointer items-center justify-center text-foreground-muted transition-colors hover:bg-primary-soft hover:text-primary-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent";
  return (
    <div className="flex h-10 items-stretch overflow-hidden rounded-lg border border-border bg-surface focus-within:border-primary focus-within:ring-4 focus-within:ring-primary/15">
      <button type="button" aria-label={`${label}: less`} disabled={value <= min} onClick={() => onChange(down(value))} className={cn(step, "border-r border-border")}>
        <Minus className="size-4" aria-hidden />
      </button>
      <label htmlFor={id} className="flex min-w-0 flex-1 cursor-text items-center justify-center gap-1 px-1">
        <input
          id={id}
          aria-label={label}
          type="number"
          min={min}
          max={max}
          value={value || ""}
          onChange={(e) => onChange(e.target.value.trim() === "" || Number.isNaN(Number(e.target.value)) ? 0 : Math.min(max, Math.max(0, Math.round(Number(e.target.value)))))}
          style={{ width: `${Math.max(2, String(value || "").length) + 0.5}ch` }}
          className="min-w-0 bg-transparent text-center text-sm font-semibold text-foreground tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        {unit && <span className="text-sm font-semibold text-foreground">{unit}</span>}
      </label>
      <button type="button" aria-label={`${label}: more`} disabled={value >= max} onClick={() => onChange(up(value))} className={cn(step, "border-l border-border")}>
        <Plus className="size-4" aria-hidden />
      </button>
    </div>
  );
}

/** A switch: a checkbox (its `label` is its name) drawn as a track and a knob; orange when on. */
export function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="relative inline-flex shrink-0 cursor-pointer items-center">
      <input type="checkbox" className="peer sr-only" aria-label={label} checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span
        aria-hidden
        className="h-6 w-11 rounded-full bg-border transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:bg-orange peer-checked:after:translate-x-5 peer-focus-visible:ring-4 peer-focus-visible:ring-orange/25"
      />
    </label>
  );
}

/** A row a switch turns on: the switch, the name with a word under it, and what the row holds when on (`offText` when off). Tinted orange when on. */
export function ToggleRow({
  title,
  sub,
  on,
  onToggle,
  switchLabel,
  offText,
  across = false,
  slim = false,
  tone = "lunch",
  children,
}: {
  title: string;
  sub?: string;
  on: boolean;
  onToggle: (on: boolean) => void;
  switchLabel: string;
  offText: string;
  /**
   * In a wide container (the row's ancestor is a container query, 2026-11-23: Assembly, Lunch and Short break in one line) the switch and the name are on
   * top and what the row holds under them, so a few rows sit side by side. Narrow, it is the row it always was.
   */
  across?: boolean;
  /**
   * One thin row of rows one under the other (2026-12-25, owner: the assembly's − and + on the line of its name, less height, all lined up): the
   * name keeps one width, so the boxes of each row start at the same place.
   */
  slim?: boolean;
  /** Its colour when on, as in the day's slots (2026-12-26, owner): the lunch orange, the assembly and a short break grey. */
  tone?: "lunch" | "break";
  children?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-xl border px-4 transition-colors",
        slim ? "py-2" : "py-3",
        // `relative`: a badge of the row (the length of the lunch) may sit at its top right corner.
        across && "relative @4xl:flex-col @4xl:flex-nowrap @4xl:items-start @4xl:gap-y-3",
        !on ? "border-border bg-surface" : tone === "break" ? "border-border bg-surface-muted" : "border-orange/40 bg-orange-soft/60"
      )}
    >
      <div className={cn("flex items-center gap-4", slim && "sm:w-48 sm:shrink-0")}>
        <Switch label={switchLabel} checked={on} onChange={onToggle} />
        <div className="min-w-[7.5rem]">
          <p className="text-sm font-bold text-foreground">{title}</p>
          {sub && <p className="text-xs text-foreground-muted">{sub}</p>}
        </div>
      </div>
      <div className={cn("flex min-w-0 flex-1 flex-wrap items-center gap-2", across && "@4xl:w-full @4xl:flex-none")}>{on ? children : <span className="text-sm text-foreground-muted">{offText}</span>}</div>
    </div>
  );
}

/** "9:15–9:20 AM" when both are in the morning (or both after noon), else "11:45 AM–12:05 PM": shorter, for a line under a figure. */
function shortRange(start: string, end: string) {
  const a = clock12(start);
  const b = clock12(end);
  const half = (t: string) => t.slice(-2);
  return half(a) === half(b) ? `${a.slice(0, -3)}–${b}` : `${a}–${b}`;
}

const minutesOf = (s: Slot) => Math.max(1, (clockToMinutes(s.end) ?? 0) - (clockToMinutes(s.start) ?? 0));

/** How a slot of a bar looks: periods blue in two shades (one after the other), the lunch orange, a short break grey. */
function slotTone(kind: Slot["kind"], index: number) {
  if (kind === "lunch") return "bg-orange-soft text-orange-hover ring-1 ring-inset ring-orange/40";
  if (kind === "break") return "bg-surface-muted text-foreground-muted ring-1 ring-inset ring-border";
  return index % 2 === 0 ? "bg-primary-soft text-primary-deep ring-1 ring-inset ring-primary/15" : "bg-primary/15 text-primary-deep ring-1 ring-inset ring-primary/20";
}

/**
 * The day at a glance: every slot of the day (the arrival, the assembly, each period "P1", the lunch, a break) as a box of the same size, its name
 * and its times inside ("08:30–09:10"), in the order of the day (2026-11-22, user: "ek jaise box, same height width, andar hi time"; the boxes used
 * to be as wide as their minutes, with the times under the bar, and a short one lost its name). The boxes wrap onto a second line when the card is
 * too narrow for all of them. `aria-label` "<name>, period by period".
 */
export function DayBar({ name, slots }: { name: string; slots: readonly Slot[] }) {
  let period = 0;
  return (
    <ol aria-label={`${name}, period by period`} className="grid grid-cols-[repeat(auto-fit,minmax(5.75rem,1fr))] gap-1.5">
      {withoutArrival(slots).map((s, i) => {
        if (s.kind === "period") period += 1;
        const label = s.kind === "period" ? `P${period}` : s.label || (s.kind === "lunch" ? "Lunch" : "Break");
        return (
          <li key={i} title={`${s.kind === "period" ? `Period ${period}` : label} · ${clock12(s.start)}–${clock12(s.end)}`} className={cn("flex h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 text-center", slotTone(s.kind, period - 1))}>
            <span className="max-w-full truncate text-xs font-bold">{label}</span>
            <span className="whitespace-nowrap text-[11px] font-semibold tabular-nums opacity-80">
              {clock12(s.start)}–{clock12(s.end)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** A thin bar of a day for a card (a department, a class): its periods and breaks as small blocks, as wide as their minutes. */
export function MiniBar({ slots }: { slots: readonly Slot[] }) {
  let period = 0;
  return (
    <div aria-hidden className="flex h-2.5 gap-0.5">
      {withoutArrival(slots).map((s, i) => {
        if (s.kind === "period") period += 1;
        return (
          <span
            key={i}
            style={{ flexGrow: minutesOf(s), flexBasis: 0 }}
            className={cn("rounded-full", s.kind === "lunch" ? "bg-orange/60" : s.kind === "break" ? "bg-success/40" : period % 2 === 0 ? "bg-primary/35" : "bg-primary/20")}
          />
        );
      })}
    </div>
  );
}

/**
 * The figures of a day, from its rows (2026-11-22): **School time** (first row to last, how long), **Class time** (first period to the end, and what
 * comes before it: "After arrival 5 min + assembly 15 min"), **Periods** ("6 × 40 min", or "6 periods" with "35–40 min each") and the **Lunch** (from when to when,
 * how long). Four on the School timings page; two in a row when the box they are in is narrow. `compact` is for a department's and a special day's window
 * (2026-12-19, owner: the cards were too tall there): three small cards in one line, without Periods (the window lists every period).
 */
export function DayFigures({ slots, of = "school", compact = false, till }: { slots: readonly Slot[]; /** The school ends later than these rows, with its last class (2026-12-29): "18:20", "Class 8 ends last". */ till?: { end: string; who: string }; /** Whose day it is: a department's window says "Department time" (2026-12-29). */ of?: DayOf; compact?: boolean }) {
  const length = (s: Slot) => (clockToMinutes(s.end) ?? 0) - (clockToMinutes(s.start) ?? 0);
  // A department's time is from its first period, as its window's "Department class starts" (2026-12-29).
  const first = of === "department" ? slots.find((s) => s.kind === "period") : slots[0];
  const last = slots[slots.length - 1];
  const periods = slots.filter((s) => s.kind === "period");
  const firstPeriod = periods[0];
  const lunch = slots.find((s) => s.kind === "lunch");
  const counts = new Map<number, number>();
  for (const p of periods) counts.set(length(p), (counts.get(length(p)) ?? 0) + 1);
  const usual = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0];
  // Periods of different lengths (2026-12-19): how many, and the shortest to the longest under it.
  const mixed = counts.size > 1;
  const before = firstPeriod ? slots.slice(0, slots.indexOf(firstPeriod)) : [];
  // What comes before the classes, each with its times (2026-11-22, user chose this over "After arrival 5 min + assembly 15 min").
  const between = before.map((s) => `${s.label || "Break"} ${shortRange(s.start, s.end)}`).join(" · ");
  const open = first && last ? length({ ...first, end: last.end }) : 0;
  return (
    <div className="@container">
      {/* Class time is the widest: its line says the arrival and the assembly. */}
      <div className={cn("grid", compact ? of === "department" ? "grid-cols-1 gap-2 @lg:grid-cols-2" : "grid-cols-1 gap-2 @lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1fr)]" : "grid-cols-2 gap-3 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,0.8fr)_minmax(0,1fr)]")}>
        <FigureTile oneLine={!compact} small={compact} icon={CalendarDays} label={DAY_WORDS[of].time} value={first && last ? `${clock12(first.start)}–${clock12(till?.end ?? last.end)}` : "–"} hint={till ? till.who : open > 0 ? formatMinutes(open) : undefined} tone="info" />
        {/* A department has one start and one end, so one time (2026-12-29). */}
        {of !== "department" && <FigureTile oneLine={!compact} small={compact} icon={UsersRound} label="Class time" value={firstPeriod && last ? `${clock12(firstPeriod.start)}–${clock12(last.end)}` : "–"} hint={firstPeriod ? between || "From when school starts" : undefined} tone="primary" />}
        {!compact && <FigureTile oneLine icon={Hourglass} label="Periods" value={periods.length > 0 && usual ? (mixed ? `${periods.length} periods` : `${periods.length} × ${usual} min`) : "–"} hint={mixed ? `${Math.min(...counts.keys())}–${Math.max(...counts.keys())} min each` : undefined} tone="success" />}
        {/* From when to when the lunch is, and how long (2026-11-22: "lunch kitne baje se kitne baje tak hai"). */}
        <FigureTile oneLine={!compact} small={compact} icon={UtensilsCrossed} label="Lunch" value={lunch ? `${clock12(lunch.start)}–${clock12(lunch.end)}` : "None"} hint={lunch ? formatMinutes(length(lunch)) : undefined} tone="warning" />
      </div>
    </div>
  );
}

/**
 * A figure in a card (2026-11-23, user: "School timings ke card ka size bhi Class timetables jaisa"): the icon in a soft square at the left, the name,
 * the figure, and under it a line in small letters. Both are shown whole (they wrap rather than being cut: 2026-12-13, "8:15 AM – 12:10 …" lost its
 * PM). The same card on the School timings page, in a department's and a special day's window, and at the top of Class timetables; tight padding
 * keeps it close to the height of the Classes page's tiles.
 */
export function FigureTile({ label, value, hint, icon: Icon, tone = "primary", small = false, oneLine = false }: { label: string; value: ReactNode; hint?: string; icon: LucideIcon; tone?: Tone; small?: boolean; oneLine?: boolean }) {
  // A time and its AM / PM never part when the line wraps.
  const figure = typeof value === "string" ? value.replace(/ (?=[AP]M\b)/g, " ") : value;
  return (
    <div className={cn("flex min-w-0 items-center rounded-[var(--radius-card)] border border-border bg-surface shadow-card", small ? "gap-2.5 px-3 py-2" : "gap-4 px-4 py-3")}>
      <span className={cn("flex shrink-0 items-center justify-center", small ? "size-8 rounded-lg" : "size-11 rounded-xl", TONES[tone].tile)}>
        <Icon className={small ? "size-4" : "size-5"} aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className={small ? "text-xs font-medium text-foreground-muted" : "text-body-label"}>{label}</p>
        <p className={small ? "text-sm font-bold tabular-nums text-foreground" : oneLine ? "truncate text-lg font-bold tabular-nums text-foreground" : "text-stat-value"} title={oneLine && typeof value === "string" ? value : undefined}>{figure ?? <span className="text-foreground-muted/60">-</span>}</p>
        <p className={cn("font-medium text-foreground-muted", small ? "text-[11px]" : "min-h-4 text-xs", oneLine && "truncate")} title={hint || undefined}>
          {hint}
        </p>
      </div>
    </div>
  );
}
