import type { MarkLine } from "../../types";
import type { LineBox as Typed } from "../../utils/examMarks";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";

const markText = (v: string) => v.replace(/[^\d.]/g, "").slice(0, 6);
const NONE = "none";

/**
 * One box for one child: the marks out of the line's, or one of the school's grades. `asGrade`: the sheet is being filled with grades; a line that
 * takes a grade only (max null) is one always.
 */
export function LineBox({ line, value, label, disabled, grades, asGrade = false, onChange }: { line: MarkLine; value: Typed; label: string; disabled: boolean; grades: string[]; asGrade?: boolean; onChange: (next: Typed) => void }) {
  if (asGrade || line.max === null) {
    // A grade given before the school changed its scale stays readable.
    const names = value.grade && !grades.includes(value.grade) ? [value.grade, ...grades] : grades;
    return (
      <span className="flex items-center gap-1.5">
        <Select aria-label={label} className="w-24" disabled={disabled} value={value.grade ?? NONE} options={[{ value: NONE, label: "–" }, ...names.map((g) => ({ value: g, label: g }))]} onChange={(grade) => onChange({ marks: "", grade: grade === NONE ? null : grade })} />
        {/* The number already saved, while no grade takes its place. */}
        {!value.grade && value.marks !== "" && <span className="text-xs font-semibold text-foreground-muted">{value.marks}</span>}
      </span>
    );
  }
  const over = value.marks !== "" && Number(value.marks) > line.max;
  return (
    <span className="flex items-center gap-1.5">
      <Input aria-label={label} inputMode="decimal" className="w-20 text-right" disabled={disabled} aria-invalid={over || undefined} value={value.marks} onChange={(e) => onChange({ marks: markText(e.target.value), grade: null })} />
      {/* The grade the number was given as, while it is the saved one. */}
      {value.grade && <span className="text-xs font-semibold text-foreground">{value.grade}</span>}
    </span>
  );
}
