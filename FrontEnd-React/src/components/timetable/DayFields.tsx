import { clock12 } from "../../utils/clock";
import { useState } from "react";
import { MAX_BREAK_MINUTES, MAX_LUNCH_MINUTES, MAX_PERIOD_MINUTES, MAX_PERIODS, MIN_PERIOD_MINUTES } from "../../constants/timetable";
import { TriangleAlert } from "lucide-react";
import { DAY_WORDS, breakClash, clashMessage, classesStart, clockToMinutes, describeDay, formatMinutes, generateDay, minutesToClock, setupProblems, shiftBreaks, shiftClock, visibleClash, withArrival, withClassesAt, withPeriodLength, type DayOf, type DaySetup } from "../../utils/timings";
import { endMessage, hoursClash, hoursRows, withHoursPeriodLength, type Hours } from "../../utils/departmentDay";
import type { Slot } from "../../types";
import { cn } from "../../utils/helpers";
import { Button, quietButtonClass } from "../ui/Button";
import { Field } from "../ui/Field";
import { TimeBox } from "../ui/TimeBox";
import { Stepper, ToggleRow } from "./TimingParts";

/** "= 1 hr 30 min" under a number of minutes from an hour up, so 60 reads as 1 hr; nothing under an hour (the unit is in the box). */
function InWords({ minutes }: { minutes: number }) {
  if (minutes < 60) return null;
  return <p className="mt-1 text-xs font-semibold text-foreground">= {formatMinutes(minutes)}</p>;
}

/**
 * The two times of a break and how long it is: "10:30  to  11:00  30 min". `id` is the first box's (a warning puts the cursor there). `corner`: in a wide
 * box, where the row is across (2026-11-23, user: "20 min right end par dikhao, height kam ho"), the length is at the row's top right, on the line of its
 * name, so the boxes stay in one line; narrow, it is after the boxes.
 */
function BreakTimes({ id, name, what, from, to, onFrom, onTo, corner = false, max }: { id?: string; name: string; what: string; from: string; to: string; onFrom: (clock: string) => void; onTo: (clock: string) => void; corner?: boolean; /** The most minutes it may last: longer, its length is red and says so (the lunch, 40). */ max?: number }) {
  const start = clockToMinutes(from);
  const end = clockToMinutes(to);
  const tooLong = max !== undefined && start !== null && end !== null && end - start > max;
  return (
    <>
      <TimeBox id={id} label={`${name}: ${what} from`} value={from} onChange={onFrom} />
      <span className="text-sm text-foreground-muted">to</span>
      <TimeBox label={`${name}: ${what} to`} value={to} onChange={onTo} />
      {start !== null && end !== null && end > start && (
        <span
          className={cn(
            "rounded-full px-2.5 py-1 text-xs font-bold ring-1 ring-inset",
            tooLong ? "bg-danger-soft text-danger ring-danger/30" : "bg-orange-soft text-orange-hover ring-orange/30",
            corner && "@4xl:absolute @4xl:right-4 @4xl:top-3"
          )}
        >
          {formatMinutes(end - start)}
          {tooLong && ` · max ${max} min`}
        </span>
      )}
    </>
  );
}

/** "After Period 3": where the lunch falls in the day, from the periods before it. */
function afterPeriod(value: DaySetup, kind: "lunch" | "break"): string | undefined {
  const { slots } = generateDay(value);
  // The short break by its own start: the assembly and the arrival are rows of the same kind, and read "Before the first period" (2026-12-25).
  const at = slots.findIndex((s) => (kind === "lunch" ? s.kind === "lunch" : s.kind === "break" && s.start === value.breakStart));
  if (at < 0) return undefined;
  const before = slots.slice(0, at).filter((s) => s.kind === "period").length;
  return before > 0 ? `After Period ${before}` : "Before the first period";
}

/**
 * The short break's times when it is first turned on: ten minutes at the end of a period, from the second one on, the first such place where it
 * neither cuts a later period short nor meets the lunch (2026-11-22: no period is cut); after the second period when there is none.
 */
function firstBreak(value: DaySetup): Pick<DaySetup, "breakStart" | "breakEnd"> {
  const at = (minutes: number) => ({ breakStart: minutesToClock(Math.min(minutes, 1429)), breakEnd: minutesToClock(Math.min(minutes, 1429) + 10) });
  const periodEnds = generateDay({ ...value, breakStart: null, breakEnd: null })
    .slots.filter((s) => s.kind === "period")
    .map((s) => clockToMinutes(s.end) ?? 0)
    .slice(1, -1);
  for (const end of periodEnds) {
    const tried = { ...value, ...at(end) };
    if (setupProblems(tried).length === 0 && !breakClash(tried)) return at(end);
  }
  return at((clockToMinutes(value.start) ?? 510) + (value.arrivalMinutes ?? 0) + value.assemblyMinutes + 2 * value.periodMinutes);
}

/**
 * The few numbers a head knows about a school day, in the look of the reference pictures (2026-11-22): when school starts and when classes start
 * (apart, so everyone is in before the first period: the time between is an "Arrival" row, then the assembly), how long a period is and how many
 * periods (each a number with − and + on its sides), then a row a switch turns on for the assembly (before the first period, in minutes), the
 * lunch and a short break (each from when to when, with how long it is; the lunch says after which period it falls). `idPrefix`
 * keeps the boxes of two days apart; `name` ("Usual day", "Saturday") is said to a screen reader with each box. `showEnd` adds when the day ends,
 * worked out from the numbers (a window). `of`: whose day it is, so a class's window says "Class starts" and "Class ends", not the school's (2026-12-29). `adaptive` lays the boxes out by the width of the card they are in, not by the width of the screen.
 */
export function DayFields({ idPrefix, name, value, of = "school", adaptive = false, showEnd = false, onChange }: { idPrefix: string; name: string; value: DaySetup; of?: DayOf; adaptive?: boolean; showEnd?: boolean; onChange: (next: DaySetup) => void }) {
  const words = DAY_WORDS[of];
  // The school starts, and its classes start; a class or a department has the one start (2026-12-29, owner).
  const boxes = 2 + Number(of === "school") + Number(showEnd);
  const change = (patch: Partial<DaySetup>) => onChange({ ...value, ...patch });
  const ends = describeDay(generateDay(value).slots).end;
  const arrival = value.arrivalMinutes ?? 0;
  const classes = classesStart(value);
  // Classes start at another time: the time to come in is what is left after school starts and the assembly; the lunch and the short break move
  // with the periods, so each stays after the same period (2026-11-22). A time before school starts is kept and said (`setupProblems`).
  const setClasses = (clock: string) => {
    const at = clockToMinutes(clock);
    const opens = clockToMinutes(value.start);
    if (at === null || opens === null) return;
    const moved = withArrival(value, at - opens - value.assemblyMinutes);
    const was = classes === null ? null : clockToMinutes(classes);
    onChange(was === null ? moved : shiftBreaks(moved, at - was));
  };
  // When classes were set to start after a time to come in, a longer or shorter assembly comes out of that time, so classes keep their start
  // while it fits; with no time to come in, the assembly moves the periods as before.
  const setAssembly = (assemblyMinutes: number) => {
    if (arrival <= 0) return change({ assemblyMinutes });
    onChange(withArrival({ ...value, assemblyMinutes }, Math.max(0, arrival + value.assemblyMinutes - assemblyMinutes)));
  };
  const assemblyFrom = classes !== null && value.assemblyMinutes > 0 ? minutesToClock((clockToMinutes(classes) ?? 0) - value.assemblyMinutes) : null;
  // The assembly row stays open while its box is cleared to type a new number (0 minutes is no assembly when saved).
  const [assemblyOpen, setAssemblyOpen] = useState(value.assemblyMinutes > 0);
  const assemblyOn = assemblyOpen || value.assemblyMinutes > 0;
  // A lunch or short break that starts inside a period cuts it short: said here, with a way to move it; Save is not stopped (2026-12-19).
  const clash = visibleClash(value);
  const breakName = clash?.kind === "lunch" ? "lunch" : "the short break";
  const breakFrom = `${idPrefix}-${clash?.kind === "lunch" ? "lunch" : "break"}-from`;
  const moveBreak = (to: { start: string; end: string }) => {
    if (!clash) return;
    change(clash.kind === "lunch" ? { lunchStart: to.start, lunchEnd: to.end } : { breakStart: to.start, breakEnd: to.end });
  };

  return (
    <div className={cn("space-y-3", adaptive && "@container")}>
      {/* No "Each period" box (2026-12-25, owner: every period has its own time, so one length for all only confused): a new school's periods start
          at 40 min (`periodMinutes`, the length a period added with "Periods in the day" gets), each changed in "Time of each period". */}
      {/* The day's three main numbers stand out (2026-12-25, owner: "sabse imp cheez, alag dikhe"): a tinted band, each box on a white tile. */}
      <div
        className={cn(
          // Their names in bold, as "Period 1" (2026-12-25, owner): the label each box's Field draws first.
          "grid grid-cols-1 gap-3 rounded-xl border border-primary/20 bg-primary-soft/50 p-3 [&>*]:rounded-lg [&>*]:border [&>*]:border-border [&>*]:bg-surface [&>*]:p-3 [&>*]:shadow-sm [&>*>label]:font-bold [&>*>label]:text-foreground [&>*>p:first-child]:font-bold [&>*>p:first-child]:text-foreground",
          boxes === 3 ? (adaptive ? "@xl:grid-cols-3" : "md:grid-cols-3") : adaptive ? "@xl:grid-cols-2" : "md:grid-cols-2"
        )}
      >
        <Field quiet id={`${idPrefix}-start`} label={words.starts}>
          <TimeBox id={`${idPrefix}-start`} label={`${name}: ${words.starts.toLowerCase()}`} value={of === "school" ? value.start : (classes ?? "")} onChange={(clock) => (of === "school" ? change({ start: clock }) : onChange(withClassesAt(value, clock)))} />
        </Field>
        {of === "school" && (
          <Field quiet id={`${idPrefix}-classes`} label="Classes start">
            <TimeBox id={`${idPrefix}-classes`} label={`${name}: classes start`} value={classes ?? ""} onChange={setClasses} />
          </Field>
        )}
        {showEnd && (
          <div>
            <p className="mb-1.5 flex items-center gap-2 text-body-label">
              {words.ends} <span className="rounded-md bg-primary-soft px-1.5 py-0.5 text-[11px] font-bold text-primary-deep">auto</span>
            </p>
            <p aria-label={`${name}: ${words.ends.toLowerCase()}`} className="flex h-10 items-center rounded-lg border border-border bg-surface-muted/60 px-3.5 text-sm font-semibold tabular-nums text-foreground-muted">
              {ends ? clock12(ends) : "–"}
            </p>
          </div>
        )}
        <Field quiet id={`${idPrefix}-periods`} label="Periods in the day">
          <Stepper id={`${idPrefix}-periods`} label={`${name}: number of periods`} min={1} max={MAX_PERIODS} value={value.periods} onChange={(periods) => change({ periods })} />
        </Field>
      </div>

      <PeriodTimes
        idPrefix={idPrefix}
        name={name}
        rows={generateDay(value).slots}
        own={value.periodLengths}
        onSet={(period, minutes) => onChange(withPeriodLength(value, period, minutes))}
      />

      {/* Thin rows (2026-12-25, owner: less height, the − and + on the line of the name, all lined up): in a wide box the assembly and the short
          break side by side, the lunch under them across; one under the other when narrow. It was one line of three cards (2026-11-23). */}
      {/* The assembly as wide as it needs, the short break the rest, so its From and To stay on one line as the lunch's (2026-12-25, owner); in a
          box too narrow for that, each row is across, one under the other (still one line each). */}
      <div role="group" aria-label={`${name}: assembly, lunch and short break`} className="grid gap-2 @7xl:grid-cols-[auto_minmax(0,1fr)]">
        <ToggleRow
          slim
          tone="break"
          title="Assembly"
          sub={assemblyFrom && classes ? `${clock12(assemblyFrom)}–${clock12(classes)}` : "Before first period"}
          switchLabel={`${name}: assembly`}
          on={assemblyOn}
          onToggle={(on) => {
            setAssemblyOpen(on);
            setAssembly(on ? 15 : 0);
          }}
          offText="No assembly"
        >
          <div className="w-40">
            <Stepper id={`${idPrefix}-assembly`} label={`${name}: assembly minutes`} min={0} max={MAX_BREAK_MINUTES} unit="min" step={5} value={value.assemblyMinutes} onChange={setAssembly} />
          </div>
          <InWords minutes={value.assemblyMinutes} />
        </ToggleRow>
        <ToggleRow
          slim
          tone="break"
          title="Short break"
          sub={value.breakStart !== null ? afterPeriod(value, "break") : "Optional, e.g. 10 min"}
          switchLabel={`${name}: short break`}
          on={value.breakStart !== null}
          onToggle={(on) => change(on ? firstBreak(value) : { breakStart: null, breakEnd: null })}
          offText="Not in this day"
        >
          <BreakTimes max={MAX_BREAK_MINUTES} id={`${idPrefix}-break-from`} name={name} what="short break" from={value.breakStart ?? ""} to={value.breakEnd ?? ""} onFrom={(breakStart) => change({ breakStart })} onTo={(breakEnd) => change({ breakEnd })} />
        </ToggleRow>
        <div className="@7xl:col-span-2">
          <ToggleRow
            slim
            title="Lunch"
            sub={value.lunchStart !== null ? afterPeriod(value, "lunch") : undefined}
            switchLabel={`${name}: lunch break`}
            on={value.lunchStart !== null}
            onToggle={(on) => change(on ? { lunchStart: "10:30", lunchEnd: "11:00" } : { lunchStart: null, lunchEnd: null })}
            offText="No lunch"
          >
            <BreakTimes max={MAX_LUNCH_MINUTES} id={`${idPrefix}-lunch-from`} name={name} what="lunch" from={value.lunchStart ?? ""} to={value.lunchEnd ?? ""} onFrom={(lunchStart) => change({ lunchStart })} onTo={(lunchEnd) => change({ lunchEnd })} />
          </ToggleRow>
        </div>
      </div>

      {clash && (
        <LineUpWarning
          message={clashMessage(clash)}
          moves={[...(clash.earlier ? [{ label: `Move ${breakName} to ${clock12(clash.earlier.start)}`, run: () => moveBreak(clash.earlier!) }] : []), { label: `Move ${breakName} to ${clock12(clash.moveTo.start)}`, run: () => moveBreak(clash.moveTo) }]}
          typeLabel={`Change ${clash.kind === "lunch" ? "lunch" : "short break"} time`}
          onType={() => focusBox(breakFrom)}
        />
      )}
    </div>
  );
}

/**
 * The time of each period (2026-12-19, owner: fully custom timing): every period starts at the school's length (40 min for a new school) and can
 * be given its own; one that differs is tinted. A number on the way to being typed (an empty box, "3" before "35") stays in its box and changes
 * nothing.
 */
function PeriodTimes({ idPrefix, name, rows, own, onSet }: {
  idPrefix: string;
  name: string;
  /** The rows of the day as it is. */
  rows: readonly Slot[];
  own: Record<number, number> | undefined;
  onSet: (period: number, minutes: number) => void;
}) {
  const [draft, setDraft] = useState<{ period: number; minutes: number } | null>(null);
  const periods = rows.filter((s) => s.kind === "period");
  if (periods.length === 0) return null;
  const set = (period: number, minutes: number) => {
    if (minutes < MIN_PERIOD_MINUTES || minutes > MAX_PERIOD_MINUTES) return setDraft({ period, minutes });
    setDraft(null);
    onSet(period, minutes);
  };
  return (
    // A section of its own with a heading in bold (2026-12-25, owner); no "All 40 min" button (it only confused: each period has its own time).
    <div role="group" aria-label={`${name}: time of each period`} className="space-y-3 rounded-xl border border-border bg-surface-muted/50 p-3">
      <p className="text-base font-bold text-foreground">Time of each period</p>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-2">
        {periods.map((slot, i) => {
          const n = i + 1;
          const minutes = (clockToMinutes(slot.end) ?? 0) - (clockToMinutes(slot.start) ?? 0);
          return (
            <div key={n} onBlur={() => setDraft(null)} className={cn("space-y-1.5 rounded-xl border p-2.5", i % 2 === 0 ? "bg-primary-soft" : "bg-primary/15", own?.[n] !== undefined ? "border-primary ring-1 ring-primary/40" : "border-primary/20")}>
              <p className="text-xs font-bold text-foreground">
                Period {n}
                <span className="block font-medium tabular-nums text-foreground-muted">
                  {clock12(slot.start)}–{clock12(slot.end)}
                </span>
              </p>
              <Stepper id={`${idPrefix}-period-${n}`} label={`${name}: minutes in period ${n}`} min={MIN_PERIOD_MINUTES} max={MAX_PERIOD_MINUTES} unit="min" step={5} value={draft?.period === n ? draft.minutes : minutes} onChange={(next) => set(n, next)} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Puts the cursor in a box (by its id), brought into view: a warning's "Change ... time" (for a time box: its hour). */
function focusBox(id: string) {
  const box = document.getElementById(id);
  box?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  // A time box is a group of its hour, minute and AM / PM: the cursor goes to its first part.
  (box?.matches("input, button, textarea") ? box : box?.querySelector<HTMLElement>("button"))?.focus();
}

/**
 * A period that a break or the end of the day cuts short: said, with a button for each way to move it and a link that puts the cursor in the
 * box to type another time. It does not stop Save.
 */
function LineUpWarning({ message, moves, typeLabel, onType }: { message: string; moves: { label: string; run: () => void }[]; typeLabel: string; onType: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3">
      <TriangleAlert className="size-4 shrink-0 text-warning" aria-hidden />
      <p className="min-w-0 flex-1 basis-60 text-sm font-medium text-warning">{message}</p>
      <div className="flex flex-wrap items-center gap-3">
        {moves.map((m) => (
          <Button key={m.label} size="sm" variant="outline" onClick={m.run}>
            {m.label}
          </Button>
        ))}
        <button type="button" onClick={onType} className={quietButtonClass}>
          {typeLabel}
        </button>
      </div>
    </div>
  );
}

/** The lunch's times when it is first turned on in a day of hours: 10:30 to 11:00 when that is inside the day, else half an hour in the middle of it. */
function firstLunch(hours: Hours): Pick<Hours, "lunchStart" | "lunchEnd"> {
  const from = clockToMinutes(hours.start);
  const to = clockToMinutes(hours.end);
  if (from === null || to === null || to <= from || (from <= 630 && to >= 660)) return { lunchStart: "10:30", lunchEnd: "11:00" };
  const middle = Math.round((from + to) / 2 / 5) * 5;
  return { lunchStart: minutesToClock(Math.max(from, middle - 15)), lunchEnd: minutesToClock(Math.min(to, middle + 15)) };
}

/**
 * A department's day as hours (Pre-Primary): when it starts, when it ends, how long a period is (the school's to start with, `schoolPeriod`; its own when
 * changed, 2026-11-22) and a lunch if there is one. The same look as `DayFields`; the periods are made from these by the page. Every period is that
 * length: a lunch that starts inside a period, or an end inside one, is said with the minutes either way and a button for each.
 */
export function HoursFields({ idPrefix, name, value, schoolPeriod, onChange }: { idPrefix: string; name: string; value: Hours; schoolPeriod: number; onChange: (next: Hours) => void }) {
  const words = DAY_WORDS.department;
  const change = (patch: Partial<Hours>) => onChange({ ...value, ...patch });
  const assembly = value.assemblyMinutes ?? 0;
  const setAssembly = (minutes: number) => {
    const next: Hours = { ...value, assemblyMinutes: minutes };
    if (minutes === 0) delete next.assemblyMinutes;
    onChange(next);
  };
  // The row stays open while its box is cleared to type a new number.
  const [assemblyOpen, setAssemblyOpen] = useState(assembly > 0);
  const assemblyTo = assembly > 0 ? shiftClock(value.start, assembly) : null;
  const clash = hoursClash(value, schoolPeriod);
  const lunch = clash.lunch;
  const end = clash.end;
  return (
    <div className="@container space-y-3">
      {/* No "Each period" box here either (2026-12-25, owner): the periods start at the school's length and each is changed below. */}
      <div className="grid grid-cols-1 gap-3 @xl:grid-cols-2">
        <Field quiet id={`${idPrefix}-start`} label={words.starts}>
          <TimeBox id={`${idPrefix}-start`} label={`${name}: ${words.starts.toLowerCase()}`} value={shiftClock(value.start, (value.arrivalMinutes ?? 0) + assembly) ?? ""} onChange={(clock) => onChange(withClassesAt(value, clock))} />
        </Field>
        <Field quiet id={`${idPrefix}-end`} label={words.ends}>
          <TimeBox id={`${idPrefix}-end`} label={`${name}: ${words.ends.toLowerCase()}`} value={value.end} onChange={(end) => change({ end })} />
        </Field>
      </div>
      <PeriodTimes
        idPrefix={idPrefix}
        name={name}
        rows={hoursRows(value, schoolPeriod) ?? []}
        own={value.periodLengths}
        onSet={(period, minutes) => onChange(withHoursPeriodLength(value, schoolPeriod, period, minutes))}
      />
      {/* As in a class's timing (2026-12-29, owner): the assembly comes first, then the first period. */}
      <ToggleRow
        slim
        tone="break"
        title="Assembly"
        sub={assemblyTo ? `${clock12(value.start)}–${clock12(assemblyTo)}` : "Before first period"}
        switchLabel={`${name}: assembly`}
        on={assemblyOpen || assembly > 0}
        onToggle={(on) => {
          setAssemblyOpen(on);
          setAssembly(on ? 15 : 0);
        }}
        offText="No assembly"
      >
        <div className="w-40">
          <Stepper id={`${idPrefix}-assembly`} label={`${name}: assembly minutes`} min={0} max={MAX_BREAK_MINUTES} unit="min" step={5} value={assembly} onChange={setAssembly} />
        </div>
        <InWords minutes={assembly} />
      </ToggleRow>
      <ToggleRow
        slim
        title="Lunch"
        switchLabel={`${name}: lunch break`}
        on={value.lunchStart !== null}
        onToggle={(on) => change(on ? firstLunch(value) : { lunchStart: null, lunchEnd: null })}
        offText="No lunch"
      >
        <BreakTimes max={MAX_LUNCH_MINUTES} id={`${idPrefix}-lunch-from`} name={name} what="lunch" from={value.lunchStart ?? ""} to={value.lunchEnd ?? ""} onFrom={(lunchStart) => change({ lunchStart })} onTo={(lunchEnd) => change({ lunchEnd })} />
      </ToggleRow>
      {lunch && (
        <LineUpWarning
          message={clashMessage(lunch)}
          moves={[
            ...(lunch.earlier ? [{ label: `Move lunch to ${clock12(lunch.earlier.start)}`, run: () => change({ lunchStart: lunch.earlier!.start, lunchEnd: lunch.earlier!.end }) }] : []),
            { label: `Move lunch to ${clock12(lunch.moveTo.start)}`, run: () => change({ lunchStart: lunch.moveTo.start, lunchEnd: lunch.moveTo.end }) },
          ]}
          typeLabel="Change lunch time"
          onType={() => focusBox(`${idPrefix}-lunch-from`)}
        />
      )}
      {end && (
        <LineUpWarning
          message={endMessage(end)}
          moves={[...(end.earlier ? [{ label: `End at ${clock12(end.earlier)}`, run: () => change({ end: end.earlier! }) }] : []), { label: `End at ${clock12(end.later)}`, run: () => change({ end: end.later }) }]}
          typeLabel="Change end time"
          onType={() => focusBox(`${idPrefix}-end`)}
        />
      )}
    </div>
  );
}

/** The colours the periods of a timeline take in turn; a lunch and a break have their own. */
const PERIOD_TONES = [
  "border-primary/20 bg-primary-soft text-primary-deep",
  "border-success-line bg-success-soft text-success",
  "border-info-line bg-info-soft text-info",
];

/**
 * The day the numbers make, as small blocks: each period with its times, the lunch and breaks between them, and what had to be adjusted
 * to fit (a period cut short so lunch starts on time). `chips` (the default) wrap in a line of plain blocks; `line` is the timeline of
 * the School timings page: the blocks in one row on a thin line, each period in its own soft colour, the row scrolls when it is longer
 * than the card.
 */
export function DayPreview({ name, value, variant = "chips" }: { name: string; value: DaySetup; variant?: "chips" | "line" }) {
  const { slots, notes } = generateDay(value);
  let period = 0;
  const line = variant === "line";
  return (
    <div className="space-y-2">
      <div className={cn(line && "overflow-x-auto pb-1")}>
        <ol
          aria-label={`${name}, period by period`}
          className={cn(line ? "relative flex min-w-max items-stretch gap-2.5 px-0.5 py-1 before:absolute before:inset-x-2 before:top-1/2 before:h-px before:bg-border" : "flex flex-wrap gap-1.5")}
        >
          {slots.map((slot, i) => {
            if (slot.kind === "period") period += 1;
            const title = slot.kind === "period" ? `Period ${period}` : slot.label || (slot.kind === "lunch" ? "Lunch" : "Break");
            const rest = "border-border bg-surface-muted text-foreground-muted";
            const lunch = "border-warning-line bg-warning-soft text-warning";
            const tone =
              slot.kind === "period" ? (line ? PERIOD_TONES[(period - 1) % PERIOD_TONES.length] : "border-border bg-surface text-foreground") : slot.kind === "lunch" ? lunch : rest;
            return (
              <li key={i} className={cn("rounded-lg border px-2.5 py-1.5 text-xs", line && "relative z-10 rounded-xl px-3 py-2", tone)}>
                <span className="block font-bold">{title}</span>
                <span className="block tabular-nums">
                  {clock12(slot.start)}–{clock12(slot.end)}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
      {notes.map((note) => (
        <p key={note} className="text-xs font-medium text-warning">
          {note}
        </p>
      ))}
    </div>
  );
}
