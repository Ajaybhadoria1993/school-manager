import type { MarkLine } from "../../types";
import { lineAbsent, type LineBox as Typed } from "../../utils/examMarks";
import { cn } from "../../utils/helpers";
import { absentAsk } from "../../utils/absentAsk";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import { useAsk } from "../ui/useAsk";

const markText = (v: string) => v.replace(/[^\d.]/g, "").slice(0, 6);
const NONE = "none";

interface Props {
  line: MarkLine;
  value: Typed;
  label: string;
  disabled: boolean;
  grades: string[];
  asGrade?: boolean;
  /** The child whose own Absent button the line has; left out, it has none (the child's Absent box says it). */
  child?: string;
  onChange: (next: Typed) => void;
}

/**
 * One box for one child: the marks out of the line's, or one of the school's grades, and for a line of a split paper its own Absent (2027-01-01, the owner:
 * away in the oral but there in the written is absent in the oral only). `asGrade`: the sheet is being filled with grades; a line that takes a grade
 * only (max null) is one always.
 */
export function LineBox({ line, value, label, disabled, grades, asGrade = false, child, onChange }: Props) {
  const sure = useAsk();
  const shut = disabled || !!value.absent;
  const over = line.max !== null && !value.absent && value.marks !== "" && Number(value.marks) > line.max;
  // A grade given before the school changed its scale stays readable.
  const names = value.grade && !grades.includes(value.grade) ? [value.grade, ...grades] : grades;
  return (
    <span className="flex items-center gap-1.5">
      {asGrade || line.max === null ? (
        <>
          <Select aria-label={label} className="w-24" disabled={shut} value={value.grade ?? NONE} options={[{ value: NONE, label: "–" }, ...names.map((g) => ({ value: g, label: g }))]} onChange={(grade) => onChange({ marks: "", grade: grade === NONE ? null : grade })} />
          {/* The number already saved, while no grade takes its place. */}
          {!value.grade && value.marks !== "" && <span className="text-xs font-semibold text-foreground-muted">{value.marks}</span>}
        </>
      ) : (
        <>
          <Input aria-label={label} inputMode="decimal" className="w-20 text-right" disabled={shut} aria-invalid={over || undefined} value={value.marks} onChange={(e) => onChange({ marks: markText(e.target.value), grade: null })} />
          {/* The grade the number was given as, while it is the saved one. */}
          {value.grade && <span className="text-xs font-semibold text-foreground">{value.grade}</span>}
        </>
      )}
      {child && (
        <button
          type="button"
          aria-pressed={!!value.absent}
          aria-label={`${child} was absent in ${line.name}`}
          disabled={disabled}
          onClick={() => sure.ask(absentAsk(child, !value.absent, line.name), () => onChange(lineAbsent(value, !value.absent)))}
          className={cn(
            "h-10 shrink-0 cursor-pointer rounded-lg border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-60",
            value.absent ? "border-danger/40 bg-danger-soft text-danger" : "border-border bg-surface text-foreground-muted hover:border-danger/40 hover:text-danger"
          )}
        >
          Absent
        </button>
      )}
      {sure.dialog}
    </span>
  );
}
