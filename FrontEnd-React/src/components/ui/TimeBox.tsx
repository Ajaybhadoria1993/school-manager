import { X } from "lucide-react";
import { cn } from "../../utils/helpers";
import { Select } from "./Select";

const pad = (n: number) => String(n).padStart(2, "0");
const HOURS = Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: pad(i + 1) }));
const MINUTES = Array.from({ length: 60 }, (_, i) => ({ value: String(i), label: pad(i) }));

/** 12-hour clock to 24-hour: 12 AM is 00, 12 PM is 12, 1 PM is 13. */
const to24 = (hour12: number, pm: boolean) => (hour12 % 12) + (pm ? 12 : 0);

/**
 * A time of day, set in three picks (2026-12-24, owner: "hour select, minute select, AM PM, jaldi set ho"): an Hour dropdown (01 to 12), a
 * Minute dropdown (00 to 59) and an AM / PM switch, in one row. No typing and no popup grid to hunt through; the 24-hour clock never shows.
 *
 * `value` and what `onChange` gives stay "13:00" ("" when no time is set yet). Picking a part of an empty time fills the rest with a
 * school-day guess (hour: 06-11 is AM, 12-05 PM; 00 minutes), so one pick already gives a whole time. `clearable` adds a small cross that
 * empties an optional time. `label` names the group ("Usual day: lunch from"); its parts are "<label> hour", "<label> minute", "<label> AM".
 */
export function TimeBox({
  id,
  label,
  value,
  onChange,
  className,
  disabled,
  invalid,
  clearable,
}: {
  id?: string;
  label: string;
  value: string;
  onChange: (clock: string) => void;
  className?: string;
  disabled?: boolean;
  invalid?: boolean;
  /** An optional time: a cross empties it. */
  clearable?: boolean;
}) {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  const hour24 = match ? Number(match[1]) : null;
  const minute = match ? Number(match[2]) : null;
  const pm = hour24 !== null && hour24 >= 12;
  const hour12 = hour24 === null ? null : hour24 % 12 === 0 ? 12 : hour24 % 12;

  const set = (h24: number, m: number) => onChange(`${pad(h24)}:${pad(m)}`);
  const pickHour = (h: number) => set(hour24 === null ? to24(h, h === 12 || h < 6) : to24(h, pm), minute ?? 0);
  const pickMinute = (m: number) => set(hour24 ?? 8, m);
  const pickHalf = (toPm: boolean) => (hour24 === null ? set(toPm ? 13 : 8, 0) : set(to24(hour12 ?? 12, toPm), minute ?? 0));

  const half = (name: "AM" | "PM") => {
    const on = match !== null && (name === "PM") === pm;
    return (
      <button
        key={name}
        type="button"
        aria-label={`${label} ${name}`}
        aria-pressed={on}
        disabled={disabled}
        onClick={() => pickHalf(name === "PM")}
        className={cn(
          "h-8 min-w-10 flex-1 cursor-pointer rounded-md px-2 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-50",
          on ? "bg-primary text-white shadow-sm" : "text-foreground-muted hover:bg-primary-soft hover:text-primary-deep"
        )}
      >
        {name}
      </button>
    );
  };

  return (
    <div id={id} role="group" aria-label={label} aria-invalid={invalid || undefined} className={cn("flex flex-wrap items-center gap-1.5", className)}>
      <Select
        aria-label={`${label} hour`}
        placeholder="--"
        options={HOURS}
        value={hour12 === null ? "" : String(hour12)}
        onChange={(v) => v && pickHour(Number(v))}
        disabled={disabled}
        invalid={invalid}
        className="w-16"
        triggerClassName="h-10 pl-2.5 pr-2 tabular-nums"
      />
      <span aria-hidden className="font-bold text-foreground-muted">
        :
      </span>
      <Select
        aria-label={`${label} minute`}
        placeholder="--"
        options={MINUTES}
        value={minute === null ? "" : String(minute)}
        onChange={(v) => v && pickMinute(Number(v))}
        disabled={disabled}
        invalid={invalid}
        className="w-16"
        triggerClassName="h-10 pl-2.5 pr-2 tabular-nums"
      />
      <div className="flex rounded-lg border border-border bg-primary-soft/60 p-0.5">{(["AM", "PM"] as const).map(half)}</div>
      {clearable && match && !disabled && (
        <button
          type="button"
          aria-label={`Clear ${label}`}
          onClick={() => onChange("")}
          className="flex size-7 cursor-pointer items-center justify-center rounded-md text-foreground-muted transition-colors hover:bg-danger-soft hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
        >
          <X className="size-4" aria-hidden />
        </button>
      )}
    </div>
  );
}
