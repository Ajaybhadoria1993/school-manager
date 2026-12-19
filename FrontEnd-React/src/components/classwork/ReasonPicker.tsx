import { Select } from "../ui/Select";

/** The usual reasons of an absence, a late coming and a leave; anything else is written in the box beside them. */
export const ABSENT_REASONS = ["Sick / fever", "Family function", "Out of town", "Family emergency"] as const;
export const LATE_REASONS = ["School bus late", "Traffic", "Woke up late", "Doctor visit"] as const;
export const HALF_DAY_REASONS = ["Went home sick", "Family work", "Doctor visit", "Left after lunch"] as const;
export const LEAVE_REASONS = ["Sick / fever", "Family function", "Out of town", "Family emergency", "Medical appointment"] as const;

/** An absence or a late coming nobody gave a reason for: nothing is saved, and it is read back as these words. */
export const NOT_INFORMED = "Not informed";

/**
 * Why a child is absent, late or on leave: the usual reasons in a dropdown, and a box beside it to write any other. `of` names them for the
 * screen reader ("Choose a reason for Asha Verma"). With `blank` the list starts with "Not informed", which is no reason at all.
 */
export function ReasonPicker({
  of,
  options,
  value,
  onChange,
  blank = false,
  maxLength,
  invalid,
}: {
  of: string;
  options: readonly string[];
  value: string;
  onChange: (reason: string) => void;
  blank?: boolean;
  maxLength: number;
  invalid?: boolean;
}) {
  const chosen = value === "" ? (blank ? NOT_INFORMED : "") : options.includes(value) ? value : "";
  return (
    <span className="flex w-full min-w-0 flex-wrap items-center gap-2">
      <span className="w-full shrink-0 sm:w-44">
        <Select
          aria-label={`Choose a reason for ${of}`}
          options={blank ? [NOT_INFORMED, ...options] : options}
          placeholder={value ? "Own reason" : "Choose a reason"}
          value={chosen}
          onChange={(next) => onChange(next === NOT_INFORMED ? "" : next)}
          invalid={invalid}
          triggerClassName="h-9 min-h-9 text-sm"
        />
      </span>
      <input
        aria-label={`Reason for ${of}`}
        aria-invalid={invalid || undefined}
        placeholder="Or write here"
        maxLength={maxLength}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 min-w-[9rem] flex-1 rounded-lg border border-border bg-surface px-2.5 text-sm text-foreground placeholder:text-foreground-muted/70 focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/15"
      />
    </span>
  );
}
